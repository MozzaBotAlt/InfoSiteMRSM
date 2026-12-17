/*
Copyright (C) 2026 MozzaBot This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published
    by the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

const APP_CONFIG = window.APP_CONFIG || {};
const DISPLAY_NAME = String(APP_CONFIG.collegeName || 'MRSM Langkawi');
const DISPLAY_TIME_ZONE = String(APP_CONFIG.timeZone || 'Asia/Kuala_Lumpur');
const DISPLAY_LOCALE = String(APP_CONFIG.locale || 'en-MY');
const DISPLAY_DATE_LOCALE = String(APP_CONFIG.dateLocale || 'ms-MY');
const PRAYER_TIMES_ENDPOINT = String(
  APP_CONFIG.prayerTimesEndpoint || 'https://api.waktusolat.online/api/solat/KDH06'
).trim();
const PRAYER_TIMES_LABEL = String(APP_CONFIG.prayerTimesLabel || 'KDH06 Langkawi');
const VIDEO_STALL_TIMEOUT_MS = 15000;

function renderTickerAnnouncements(container, text) {
  const announcements = String(text || '').split('|').map((item) => item.trim()).filter(Boolean);
  const tickerNodes = [];
  const track = document.createElement('div');
  track.className = 'ticker-track';

  for (let copy = 0; copy < 2; copy += 1) {
    announcements.forEach((announcement, index) => {
      const item = document.createElement('span');
      item.className = 'ticker-announcement';
      item.textContent = announcement;
      tickerNodes.push(item);

      if (index < announcements.length - 1 || copy === 0) {
        const pause = document.createElement('span');
        pause.className = 'ticker-pause';
        pause.textContent = '|';
        tickerNodes.push(pause);
      }
    });
  }

  track.replaceChildren(...tickerNodes);
  container.replaceChildren(track);
}

function youtubeVideoId(url) {
  try {
    const parsedUrl = new URL(url);
    const host = parsedUrl.hostname.replace(/^www\./, '');
    let videoId = '';

    if (host === 'youtu.be') {
      videoId = parsedUrl.pathname.slice(1);
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      videoId = parsedUrl.searchParams.get('v') || parsedUrl.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] || '';
    }

    return /^[\w-]{11}$/.test(videoId) ? videoId : '';
  } catch {
    return '';
  }
}

function loadYouTubeApi() {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (window.youtubeApiPromise) {
    return window.youtubeApiPromise;
  }

  window.youtubeApiPromise = new Promise((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;
    const apiScript = document.createElement('script');
    apiScript.src = 'https://www.youtube.com/iframe_api';
    apiScript.onerror = reject;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousCallback === 'function') {
        previousCallback();
      }
      resolve(window.YT);
    };
    document.head.appendChild(apiScript);
  });

  return window.youtubeApiPromise;
}

function renderDashboardAnnouncements(slides, indexes = {}) {
  for (const section of ['maktab', 'bwp']) {
    const card = document.querySelector(`.dashboard-announcement[data-section="${section}"]`);
    const sectionSlides = [...slides].reverse().filter((item) => (
      String(item.caption || '').trim().toLowerCase() === section
      && safeHttpsUrl(item.imageUrl)
    ));
    const slide = sectionSlides.length
      ? sectionSlides[(indexes[section] || 0) % sectionSlides.length]
      : null;
    const image = card.querySelector('img');
    const title = card.querySelector('h3');
    const message = card.querySelector('.announcement-message');
    const imageUrl = safeHttpsUrl(slide?.imageUrl);

    card.classList.toggle('has-image', Boolean(imageUrl));
    image.hidden = !imageUrl;
    if (imageUrl) {
      if (image.dataset.currentUrl !== imageUrl) {
        image.dataset.currentUrl = imageUrl;
        image.src = imageUrl;
        card.classList.remove('is-sliding');
        void card.offsetWidth;
        card.classList.add('is-sliding');
        image.addEventListener('animationend', () => card.classList.remove('is-sliding'), { once: true });
      }
      image.alt = slide?.title || `${section.toUpperCase()} announcement`;
    } else {
      image.removeAttribute('src');
      delete image.dataset.currentUrl;
      image.alt = '';
      card.classList.remove('is-sliding');
    }

    title.textContent = slide?.title || 'No announcement';
    message.textContent = slide?.message || (slide ? '' : 'Updates will appear here.');
  }
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function renderTimetable(urlValue) {
  const frame = document.getElementById('timetable-frame');
  const placeholder = document.getElementById('timetable-placeholder');
  if (!frame || !placeholder) {
    return;
  }
  const url = safeHttpsUrl(urlValue);
  frame.hidden = !url;
  placeholder.hidden = Boolean(url);
  if (url && frame.src !== url) {
    frame.src = url;
  } else if (!url) {
    frame.removeAttribute('src');
  }
}

const KDH06_PRAYER_ENDPOINT = PRAYER_TIMES_ENDPOINT;
const MALAYSIA_TIME_ZONE = DISPLAY_TIME_ZONE;
const HIJRI_MONTHS_MS = [
  'Muharam', 'Safar', 'Rabiulawal', 'Rabiulakhir', 'Jamadilawal', 'Jamadilakhir',
  'Rejab', 'Syaaban', 'Ramadan', 'Syawal', 'Zulkaedah', 'Zulhijjah'
];
let cachedKdh06Schedule = null;
let cachedKdh06At = 0;
let cachedKdh06YearMonth = '';
let currentPrayerSchedule = null;

function kualaLumpurDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MALAYSIA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function kualaLumpurDateKey(date = new Date()) {
  const { year, month, day } = kualaLumpurDateParts(date);
  return `${year}-${month}-${day}`;
}

function malaysiaIsoFromDateTimeInput(value) {
  const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2})?$/);
  if (!match) {
    throw new Error('Enter a valid event date and time.');
  }
  return `${match[1]}T${match[2]}:00+08:00`;
}

function malaysiaDateTimeInputValue(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return '';
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MALAYSIA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

function solatDateKey(dateText) {
  const match = String(dateText || '').match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!match) {
    return '';
  }
  const monthNumber = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  }[match[2].toLowerCase()];
  return monthNumber ? `${match[3]}-${monthNumber}-${match[1].padStart(2, '0')}` : '';
}

async function fetchKdh06Schedule() {
  const { year, month } = kualaLumpurDateParts();
  const currentYearMonth = `${year}-${month}`;
  if (
    cachedKdh06Schedule
    && cachedKdh06YearMonth === currentYearMonth
    && Date.now() - cachedKdh06At < 6 * 60 * 60 * 1000
  ) {
    return cachedKdh06Schedule;
  }

  const endpoint = new URL(KDH06_PRAYER_ENDPOINT);
  endpoint.searchParams.set('month', String(Number(month)));
  endpoint.searchParams.set('year', year);
  const response = await fetch(endpoint, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`KDH06 prayer schedule returned HTTP ${response.status}`);
  }
  const result = await response.json();
  if (!Array.isArray(result.prayerTime) || result.prayerTime.length === 0) {
    throw new Error('KDH06 prayer schedule has no daily entries');
  }

  cachedKdh06Schedule = result.prayerTime;
  cachedKdh06At = Date.now();
  cachedKdh06YearMonth = currentYearMonth;
  return cachedKdh06Schedule;
}

async function prayerScheduleForToday() {
  const schedule = await fetchKdh06Schedule();
  const dateKey = kualaLumpurDateKey();
  const today = schedule.find((day) => solatDateKey(day.date) === dateKey);
  if (!today) {
    throw new Error(`KDH06 schedule has no entry for ${dateKey}`);
  }
  return today;
}

function formatHijriDate(hijriDate) {
  const match = String(hijriDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return hijriDate || 'Hijri date unavailable';
  }
  const month = HIJRI_MONTHS_MS[Number(match[2]) - 1];
  return month
    ? `${Number(match[3])} ${month} ${match[1]}H`
    : hijriDate;
}

function prayerTimeMinutes(value) {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function kualaLumpurClockParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: MALAYSIA_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
}

function nextPrayerInfo(schedule, now = new Date()) {
  const nowParts = kualaLumpurClockParts(now);
  const currentSeconds = nowParts.hour * 3600 + nowParts.minute * 60 + nowParts.second;
  const prayers = [
    ['Subuh', schedule.fajr],
    ['Zohor', schedule.dhuhr],
    ['Asar', schedule.asr],
    ['Maghrib', schedule.maghrib],
    ['Isyak', schedule.isha]
  ];

  for (const [name, value] of prayers) {
    const minutes = prayerTimeMinutes(value);
    if (minutes !== null && minutes * 60 > currentSeconds) {
      return { name, secondsUntil: minutes * 60 - currentSeconds };
    }
  }

  const fajr = prayerTimeMinutes(schedule.fajr);
  return {
    name: 'Subuh',
    secondsUntil: fajr === null ? 0 : 24 * 60 * 60 - currentSeconds + fajr * 60
  };
}

function updatePrayerCountdown(schedule) {
  const name = document.getElementById('next-prayer-name');
  const countdown = document.getElementById('next-prayer-countdown');
  if (!name || !countdown) {
    return;
  }
  const next = nextPrayerInfo(schedule);
  const hours = Math.floor(next.secondsUntil / 3600);
  const minutes = Math.floor((next.secondsUntil % 3600) / 60);
  const seconds = next.secondsUntil % 60;
  name.textContent = next.name;
  countdown.textContent = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

async function updatePrayerTimes() {
  const status = document.getElementById('prayer-status');
  if (!status) {
    return;
  }
  try {
    const today = await prayerScheduleForToday();
    currentPrayerSchedule = today;
    const prayerEntries = [
      ['fajr', 'Subuh'],
      ['syuruk', 'Syuruk'],
      ['dhuhr', 'Zohor'],
      ['asr', 'Asar'],
      ['maghrib', 'Maghrib'],
      ['isha', 'Isyak']
    ];
    const prayerItems = [...document.querySelectorAll('.prayer-time')];
    prayerEntries.forEach(([key], index) => {
      if (prayerItems[index]) {
        prayerItems[index].querySelector('time').textContent = String(today[key] || '--:--').slice(0, 5);
      }
    });

    const hijriDate = document.getElementById('hijri-date');
    if (hijriDate) {
      hijriDate.textContent = formatHijriDate(today.hijri);
    }
    status.textContent = PRAYER_TIMES_LABEL;
    updatePrayerCountdown(today);
  } catch (error) {
    status.textContent = 'Prayer times unavailable';
    console.warn('Unable to load the KDH06 Langkawi prayer schedule.', error);
  }
}

async function initFeedDisplayPage() {
  const stage = document.getElementById('media-stage');
  const emptyState = document.getElementById('empty-state');
  const videoAudioToggle = document.getElementById('video-audio-toggle');
  const slidingText = document.getElementById('sliding-text');
  const clock = document.getElementById('display-clock');
  const gregorianDate = document.getElementById('gregorian-date');
  const calendarEvents = document.getElementById('calendar-events');
  const eventTitle = document.getElementById('event-countdown-title');
  const eventTime = document.getElementById('event-countdown-time');
  const soundToggle = document.getElementById('alert-sound-toggle');
  const solatOverlay = document.getElementById('solat-overlay');
  const solatClock = document.getElementById('overlay-solat-clock');
  const solatDate = document.getElementById('overlay-solat-date');
  const hijriDate = document.getElementById('overlay-hijri-date');
  const solatStatus = document.getElementById('overlay-solat-status');
  const solatEventBanner = document.getElementById('overlay-solat-event-banner');
  const solatEventTitle = document.getElementById('overlay-solat-event-title');
  const solatEventImage = document.getElementById('overlay-solat-event-image');
  const announcementIndexes = { maktab: 0, bwp: 0 };
  let announcementTimerId = null;
  let displayData = { slides: [], slidingText: '', settings: {}, events: [] };
  let slides = displayData.slides;
  let events = displayData.events;
  let currentIndex = 0;
  let playbackId = 0;
  let failedPlaybackId = -1;
  let timerId = null;
  let videoStallTimerId = null;
  let solatClockTimerId = null;
  let solatReturnTimerId = null;
  let lastOpenedEventId = '';
  let youtubePlayer = null;
  let youtubePlayerReady = false;
  let activeYoutubeVideoId = '';
  let activeYoutubePlayback = 0;
  const youtubeMount = document.createElement('div');
  youtubeMount.id = 'youtube-player';
  youtubeMount.hidden = true;
  const slideLayer = document.createElement('div');
  slideLayer.className = 'display-slide-layer';
  slideLayer.replaceChildren(emptyState);
  stage.replaceChildren(slideLayer, youtubeMount);
  let youtubeAudioEnabled = true;
  let alertAudioContext = null;
  let alertSoundEnabled = false;
  let lastEventBeep = '';

  function cleanupVideoSources() {
    window.clearTimeout(videoStallTimerId);
    videoStallTimerId = null;
    slideLayer.querySelectorAll('video').forEach((video) => {
      video.pause();
      video.removeAttribute('src');
      video.querySelectorAll('source').forEach((source) => source.removeAttribute('src'));
      video.load();
    });
  }

  function watchVideoProgress(video, playback) {
    if (playback !== playbackId || stage.querySelector('video') !== video) {
      return;
    }
    if (
      video.ended
      || (Number.isFinite(video.duration) && video.duration > 0
        && video.currentTime > 0
        && video.currentTime >= video.duration - 0.25)
    ) {
      advance(playback);
      return;
    }
    window.clearTimeout(videoStallTimerId);
    videoStallTimerId = window.setTimeout(() => {
      if (playback !== playbackId || stage.querySelector('video') !== video) {
        return;
      }
      console.warn('Video playback stalled; skipping to the next slide.');
      advance(playback);
    }, VIDEO_STALL_TIMEOUT_MS);
  }

  function pauseYouTubePlayer() {
    if (youtubePlayer && youtubePlayerReady) {
      youtubePlayer.pauseVideo();
    }
  }

  function updateSolatOverlayClock() {
    const now = new Date();
    solatClock.textContent = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
      timeZone: DISPLAY_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(now);
    solatDate.textContent = new Intl.DateTimeFormat(DISPLAY_DATE_LOCALE, {
      timeZone: DISPLAY_TIME_ZONE,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(now);
    if (currentPrayerSchedule) {
      const next = nextPrayerInfo(currentPrayerSchedule, now);
      const hours = Math.floor(next.secondsUntil / 3600);
      const minutes = Math.floor((next.secondsUntil % 3600) / 60);
      const seconds = next.secondsUntil % 60;
      document.getElementById('overlay-next-prayer-name').textContent = next.name;
      document.getElementById('overlay-next-prayer-countdown').textContent =
        `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
  }

  function renderSolatSchedule(schedule) {
    const prayers = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    prayers.forEach((key) => {
      const time = solatOverlay.querySelector(`[data-overlay-prayer="${key}"] time`);
      time.textContent = String(schedule[key] || '--:--').slice(0, 5);
    });
    hijriDate.textContent = formatHijriDate(schedule.hijri);
    solatStatus.textContent = PRAYER_TIMES_LABEL;
    updateSolatOverlayClock();
  }

  function closeSolatView() {
    if (solatOverlay.hidden) {
      return;
    }
    solatOverlay.hidden = true;
    window.clearInterval(solatClockTimerId);
    window.clearTimeout(solatReturnTimerId);
    window.clearTimeout(videoStallTimerId);
    videoStallTimerId = null;
    solatEventBanner.hidden = true;
    solatEventImage.removeAttribute('src');
    solatEventImage.alt = '';
    pauseYouTubePlayer();
    slideLayer.querySelectorAll('video').forEach((video) => video.pause());
    showCurrent();
  }

  function showSolatView(event, automatic = false) {
    if (event) {
      solatEventBanner.hidden = false;
      solatEventTitle.textContent = event.title;
      const imageUrl = safeHttpsUrl(event.pinnedImageUrl);
      solatEventBanner.classList.toggle('has-image', Boolean(imageUrl));
      solatEventImage.hidden = !imageUrl;
      if (imageUrl) {
        solatEventImage.src = imageUrl;
        solatEventImage.alt = event.title;
      } else {
        solatEventImage.removeAttribute('src');
        solatEventImage.alt = '';
      }
    } else {
      solatEventBanner.hidden = true;
    }

    solatOverlay.hidden = false;
    window.clearTimeout(timerId);
    timerId = null;
    pauseYouTubePlayer();
    slideLayer.querySelectorAll('video').forEach((video) => video.pause());
    updateSolatOverlayClock();
    window.clearInterval(solatClockTimerId);
    solatClockTimerId = window.setInterval(updateSolatOverlayClock, 1000);
    if (currentPrayerSchedule) {
      renderSolatSchedule(currentPrayerSchedule);
    } else {
      void prayerScheduleForToday().then((schedule) => {
        currentPrayerSchedule = schedule;
        if (!solatOverlay.hidden) {
          renderSolatSchedule(schedule);
        }
      }).catch((error) => {
        solatStatus.textContent = 'Prayer times unavailable';
        console.warn('Unable to load the Jom Solat overlay schedule.', error);
      });
    }
    window.clearTimeout(solatReturnTimerId);
    if (automatic) {
      solatReturnTimerId = window.setTimeout(closeSolatView, 60 * 1000);
    }
    window.clearTimeout(videoStallTimerId);
    videoStallTimerId = null;
  }

  function enableCurrentVideoAudio() {
    if (youtubePlayer && youtubePlayerReady) {
      youtubeAudioEnabled = true;
      youtubePlayer.unMute();
      youtubePlayer.playVideo();
      videoAudioToggle.hidden = true;
      return;
    }

    const video = stage.querySelector('video');
    if (video) {
      video.muted = false;
      void video.play().then(() => {
        videoAudioToggle.hidden = true;
      }).catch((error) => {
        videoAudioToggle.hidden = false;
        console.warn('Unable to start video audio.', error);
      });
    }
  }

  function setSoundEnabled(enabled) {
    alertSoundEnabled = enabled;
    soundToggle.textContent = enabled ? 'Sound on' : 'Enable sound';
    soundToggle.setAttribute('aria-pressed', String(enabled));
  }

  async function toggleEventSound() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      soundToggle.textContent = 'Sound unavailable';
      return;
    }

    try {
      if (!alertAudioContext) {
        alertAudioContext = new AudioContextConstructor();
      }
      if (alertSoundEnabled) {
        await alertAudioContext.suspend();
        setSoundEnabled(false);
      } else {
        await alertAudioContext.resume();
        setSoundEnabled(alertAudioContext.state === 'running');
      }
    } catch (error) {
      soundToggle.textContent = 'Sound unavailable';
      console.warn('Unable to enable event alert sound.', error);
    }
  }

  function beepForEvent() {
    if (!alertSoundEnabled || alertAudioContext?.state !== 'running') {
      return;
    }
    const oscillator = alertAudioContext.createOscillator();
    const gain = alertAudioContext.createGain();
    const now = alertAudioContext.currentTime;
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    oscillator.connect(gain);
    gain.connect(alertAudioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.17);
  }

  function formatEventTimeRemaining(milliseconds) {
    const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const time = [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
    return days ? `${days}d ${time}` : time;
  }

  function openSolatForEvent(event) {
    lastOpenedEventId = event.id;
    showSolatView(event, true);
  }

  function updateEventCountdown() {
    const now = Date.now();
    const upcoming = events
      .map((event) => ({ ...normalizeEvent(event), startsAtMs: Date.parse(event.startsAt) }))
      .filter((event) => Number.isFinite(event.startsAtMs) && event.startsAtMs > now - 1000)
      .sort((left, right) => left.startsAtMs - right.startsAtMs)[0];

    if (!upcoming) {
      eventTitle.textContent = 'NO UPCOMING EVENTS';
      eventTime.textContent = '';
      lastEventBeep = '';
      return;
    }

    const remaining = upcoming.startsAtMs - now;
    eventTitle.textContent = upcoming.title;
    eventTime.textContent = remaining > 10000
      ? formatEventTimeRemaining(remaining)
      : `STARTS IN ${formatEventTimeRemaining(remaining)}`;

    if (remaining <= 0) {
      if (lastOpenedEventId !== upcoming.id) {
        openSolatForEvent(upcoming);
      }
      return;
    }

    const secondsRemaining = Math.ceil(remaining / 1000);
    if (secondsRemaining <= 10) {
      const beepToken = `${upcoming.id}:${secondsRemaining}`;
      if (lastEventBeep !== beepToken) {
        lastEventBeep = beepToken;
        beepForEvent();
      }
    } else {
      lastEventBeep = '';
    }
  }

  function updateClockAndDate() {
    const now = new Date();
    clock.textContent = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
      timeZone: DISPLAY_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(now);
    gregorianDate.textContent = new Intl.DateTimeFormat(DISPLAY_DATE_LOCALE, {
      timeZone: DISPLAY_TIME_ZONE,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(now);
  }

  function renderCalendarEvents() {
    if (!calendarEvents) {
      return;
    }

    const now = Date.now();
    const upcoming = events
      .map((event) => ({ ...normalizeEvent(event), startsAtMs: Date.parse(event.startsAt) }))
      .filter((event) => event.title && Number.isFinite(event.startsAtMs) && event.startsAtMs > now - 1000)
      .sort((left, right) => left.startsAtMs - right.startsAtMs)
      .slice(0, 3);

    if (!upcoming.length) {
      const empty = document.createElement('li');
      empty.className = 'calendar-empty';
      empty.textContent = 'No upcoming events';
      calendarEvents.replaceChildren(empty);
      return;
    }

    const formatter = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
      timeZone: DISPLAY_TIME_ZONE,
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit'
    });
    const items = upcoming.map((event) => {
      const item = document.createElement('li');
      const time = document.createElement('time');
      const title = document.createElement('span');
      time.dateTime = event.startsAt;
      time.textContent = formatter.format(new Date(event.startsAtMs));
      title.textContent = event.title;
      item.append(time, title);
      return item;
    });
    calendarEvents.replaceChildren(...items);
  }

  function applyDashboardData() {
    renderDashboardAnnouncements(slides, announcementIndexes);
    renderTimetable(displayData.settings.timetableUrl);
    renderCalendarEvents();
    if (slidingText) {
      const tickerMessage = displayData.slidingText || '* EVERY SUNDAY: Community Gathering *';
      slidingText.hidden = !tickerMessage;
      renderTickerAnnouncements(slidingText, tickerMessage);
      slidingText.style.setProperty(
        '--ticker-duration',
        `${Math.max(5, Number(displayData.settings.tickerDuration) || 24)}s`
      );
    }
  }

  function showYouTubeFallback(playback, videoId, error) {
    if (playback !== playbackId || failedPlaybackId === playback) {
      return;
    }
    failedPlaybackId = playback;
    console.warn('YouTube playback failed; skipping this video.', error);

    pauseYouTubePlayer();
    youtubeMount.hidden = true;

    const fallback = document.createElement('div');
    fallback.className = 'display-empty-state';
    const eyebrow = document.createElement('p');
    eyebrow.className = 'empty-eyebrow';
    eyebrow.textContent = 'VIDEO UNAVAILABLE';
    const heading = document.createElement('h1');
    heading.textContent = 'Unable to play this video';
    const message = document.createElement('p');
    message.textContent = 'Moving to the next update shortly.';
    const link = document.createElement('a');
    link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Open on YouTube';
    fallback.append(eyebrow, heading, message, link);
    slideLayer.replaceChildren(fallback);
    slideLayer.hidden = false;

    timerId = window.setTimeout(() => advance(playback), 5000);
  }

  function advance(playback) {
    if (playback !== playbackId || !slides.length) {
      return;
    }
    window.clearTimeout(videoStallTimerId);
    videoStallTimerId = null;
    window.clearTimeout(timerId);
    currentIndex = (currentIndex + 1) % slides.length;
    showCurrent();
  }

  function showCurrent() {
    applyDashboardData();
    const playback = ++playbackId;
    cleanupVideoSources();
    videoAudioToggle.hidden = true;
    window.clearTimeout(timerId);
    pauseYouTubePlayer();

    if (!slides.length) {
      slideLayer.hidden = false;
      youtubeMount.hidden = true;
      slideLayer.replaceChildren(emptyState);
      emptyState.hidden = false;
      return;
    }

    const slide = slides[currentIndex];
    const videoId = youtubeVideoId(slide.videoUrl);
    youtubeAudioEnabled = true;
    emptyState.hidden = true;

    if (videoId) {
      youtubeMount.hidden = false;
      slideLayer.hidden = true;
      activeYoutubeVideoId = videoId;
      activeYoutubePlayback = playback;
      const youtubeOrigin = /^https?:$/.test(window.location.protocol)
        ? window.location.origin
        : '';
      timerId = window.setTimeout(() => {
        showYouTubeFallback(playback, videoId, new Error('YouTube player did not start playing'));
      }, VIDEO_STALL_TIMEOUT_MS);
      loadYouTubeApi().then((youtube) => {
        if (playback !== playbackId || failedPlaybackId === playback || !solatOverlay.hidden) {
          return;
        }
        if (youtubePlayer) {
          if (youtubePlayerReady) {
            youtubePlayer.loadVideoById(videoId);
          }
          return;
        }
        youtubePlayer = new youtube.Player(youtubeMount, {
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            playsinline: 1,
            rel: 0,
            ...(youtubeOrigin ? { origin: youtubeOrigin } : {})
          },
          events: {
            onReady: (event) => {
              youtubePlayerReady = true;
              if (activeYoutubePlayback !== playbackId || !solatOverlay.hidden) {
                return;
              }
              event.target.unMute();
              event.target.loadVideoById(activeYoutubeVideoId);
            },
            onStateChange: (event) => {
              if (event.data === youtube.PlayerState.PLAYING) {
                window.clearTimeout(timerId);
                timerId = null;
                videoAudioToggle.hidden = youtubeAudioEnabled;
              } else if (event.data === youtube.PlayerState.BUFFERING) {
                window.clearTimeout(timerId);
                timerId = window.setTimeout(() => {
                  showYouTubeFallback(
                    activeYoutubePlayback,
                    activeYoutubeVideoId,
                    new Error('YouTube playback stalled')
                  );
                }, VIDEO_STALL_TIMEOUT_MS);
              } else if (event.data === youtube.PlayerState.ENDED) {
                advance(activeYoutubePlayback);
              }
            },
            onAutoplayBlocked: () => {
              window.clearTimeout(timerId);
              timerId = window.setTimeout(() => {
                showYouTubeFallback(
                  activeYoutubePlayback,
                  activeYoutubeVideoId,
                  new Error('YouTube playback did not resume after autoplay was blocked')
                );
              }, VIDEO_STALL_TIMEOUT_MS);
              youtubeAudioEnabled = false;
              youtubePlayer?.mute();
              youtubePlayer?.playVideo();
              videoAudioToggle.hidden = false;
            },
            onError: (event) => showYouTubeFallback(
              activeYoutubePlayback,
              activeYoutubeVideoId,
              event.data
            )
          }
        });
      }).catch((error) => showYouTubeFallback(playback, videoId, error));
      return;
    }

    if (slide.videoUrl && !slide.imageUrl) {
      const videoUrl = safeHttpsUrl(slide.videoUrl);
      if (videoUrl) {
        const video = document.createElement('video');
        video.src = videoUrl;
        video.autoplay = true;
        video.muted = false;
        video.playsInline = true;
        video.setAttribute('webkit-playsinline', '');
        video.preload = 'metadata';
        video.addEventListener('ended', () => advance(playback), { once: true });
        video.addEventListener('playing', () => {
          videoAudioToggle.hidden = true;
          watchVideoProgress(video, playback);
        });
        video.addEventListener('timeupdate', () => watchVideoProgress(video, playback));
        video.addEventListener('waiting', () => {
          if (!videoStallTimerId) {
            watchVideoProgress(video, playback);
          }
        });
        video.addEventListener('stalled', () => {
          if (!videoStallTimerId) {
            watchVideoProgress(video, playback);
          }
        });
        video.addEventListener('error', () => {
          if (playback === playbackId) {
            console.warn('Video playback failed; skipping to the next slide.', video.error);
            advance(playback);
          }
        }, { once: true });
        youtubeMount.hidden = true;
        slideLayer.hidden = false;
        slideLayer.replaceChildren(video);
        watchVideoProgress(video, playback);
        function handlePlaybackResult(result, mutedFallback = false) {
          if (!result || typeof result.then !== 'function') {
            return;
          }
          result.catch((error) => {
            if (playback !== playbackId) {
              return;
            }
            videoAudioToggle.hidden = false;
            if (error.name === 'NotAllowedError' && !mutedFallback) {
              video.muted = true;
              handlePlaybackResult(video.play(), true);
              return;
            }
            console.warn('Video autoplay failed; skipping to the next slide.', error);
            advance(playback);
          });
        }
        try {
          handlePlaybackResult(video.play());
        } catch (error) {
          console.warn('Video playback could not be started; skipping to the next slide.', error);
          advance(playback);
        }
      } else {
        youtubeMount.hidden = true;
        slideLayer.hidden = false;
        slideLayer.replaceChildren(emptyState);
      }
      return;
    }

    if (safeHttpsUrl(slide.imageUrl)) {
      const image = document.createElement('img');
      image.className = `announcement-image template-${slide.template}`;
      image.src = safeHttpsUrl(slide.imageUrl);
      image.alt = slide.title || `${DISPLAY_NAME} announcement`;
      image.draggable = false;
      youtubeMount.hidden = true;
      slideLayer.hidden = false;
      slideLayer.replaceChildren(image);
    } else {
      slideLayer.hidden = false;
      youtubeMount.hidden = true;
      slideLayer.replaceChildren(emptyState);
      emptyState.hidden = false;
    }
    timerId = window.setTimeout(() => advance(playback), 5000);
  }

  updateClockAndDate();
  window.setInterval(updateClockAndDate, 30000);
  videoAudioToggle.addEventListener('click', enableCurrentVideoAudio);
  const solatLink = document.querySelector('.solat-link');
  if (solatLink) {
    solatLink.addEventListener('click', (event) => {
      event.preventDefault();
      showSolatView(null);
    });
  }
  solatOverlay.querySelector('.solat-overlay-close').addEventListener('click', closeSolatView);
  window.addEventListener('pagehide', () => {
    cleanupVideoSources();
    pauseYouTubePlayer();
    window.clearInterval(announcementTimerId);
  });
  if (soundToggle) {
    soundToggle.addEventListener('click', () => void toggleEventSound());
    setSoundEnabled(false);
  }
  void updatePrayerTimes();
  window.setInterval(updatePrayerTimes, 60 * 60 * 1000);
  announcementTimerId = window.setInterval(() => {
    announcementIndexes.maktab += 1;
    announcementIndexes.bwp += 1;
    renderDashboardAnnouncements(slides, announcementIndexes);
  }, 8000);
  updateEventCountdown();
  window.setInterval(updateEventCountdown, 1000);
  showCurrent();

  let lastFeed = JSON.stringify(displayData);
  let feedRefreshInProgress = false;
  async function refreshDisplayFeed() {
    if (feedRefreshInProgress) {
      return;
    }
    feedRefreshInProgress = true;
    try {
      const latestData = await loadDisplayData();
      if (lastBackendError) {
        return;
      }
      const latestFeed = JSON.stringify(latestData);
      if (latestFeed === lastFeed) {
        return;
      }
      const slidesChanged = JSON.stringify(latestData.slides) !== JSON.stringify(slides);
      lastFeed = latestFeed;
      displayData = latestData;
      slides = latestData.slides;
      events = latestData.events;
      if (slidesChanged) {
        currentIndex = slides.length ? currentIndex % slides.length : 0;
        showCurrent();
      } else {
        applyDashboardData();
        updateEventCountdown();
      }
    } finally {
      feedRefreshInProgress = false;
    }
  }

  void refreshDisplayFeed();
  window.setInterval(() => void refreshDisplayFeed(), 10000);
}

const BACKEND_API_BASE = String(APP_CONFIG.backendApiBase || window.location.origin);
const BACKEND_DATA_ENDPOINT = String(APP_CONFIG.backendDataPath || '/api/data');
const BACKEND_SAVE_ENDPOINT = String(APP_CONFIG.backendSavePath || BACKEND_DATA_ENDPOINT);
let lastBackendError = null;

function backendHeaders(headers = {}) {
  const token = document.body.classList.contains('admin-page')
    ? window.sessionStorage.getItem('signage_manager_token')
    : window.localStorage.getItem('signage_token');
  return {
    ...headers,
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

function getAnonymousDeviceId() {
  const clientKey = String(APP_CONFIG.clientKey || 'unknown');
  const storageKey = `signage_device_id:${clientKey}`;
  const existingId = window.localStorage.getItem(storageKey);
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (existingId && uuidPattern.test(existingId)) {
    return existingId;
  }
  if (!window.crypto?.getRandomValues) {
    throw new Error('This browser cannot create a secure anonymous device ID.');
  }
  const bytes = window.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  const deviceId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  window.localStorage.setItem(storageKey, deviceId);
  return deviceId;
}

async function sendDeviceHeartbeat() {
  const token = window.localStorage.getItem('signage_token');
  if (!token || !BACKEND_API_BASE.trim()) {
    return;
  }
  try {
    const response = await fetchWithTimeout(new URL('api/heartbeat', BACKEND_API_BASE), {
      method: 'POST',
      cache: 'no-store',
      headers: backendHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ deviceId: getAnonymousDeviceId() })
    });
    if (!response.ok) {
      throw new Error(`Heartbeat failed with status ${response.status}`);
    }
  } catch (error) {
    console.warn('Device heartbeat could not be recorded.', error);
  }
}

function normalizeSlide(slide = {}) {
  return {
    title: slide.title || '',
    message: slide.slidingText || slide['sliding text'] || slide.message || slide.text || '',
    imageUrl: slide.imageUrl || slide.picture || slide.image || '',
    videoUrl: slide.videoUrl || slide.youtubeUrl || slide.youtube || slide.video || '',
    duration: 5,
    caption: slide.caption || '',
    template: Math.min(10, Math.max(1, Number(slide.template) || 1))
  };
}

function normalizeEvent(event = {}) {
  const title = String(event.title || '').trim();
  const startsAt = String(event.startsAt || event.dateTime || '');
  const pinnedImageUrl = String(event.pinnedImageUrl || event.imageUrl || '');
  return {
    id: String(event.id || `${title}-${startsAt}`),
    title,
    startsAt,
    pinnedImageUrl
  };
}

const defaultSettings = {
  accentColor: '#6cc3ff',
  accentSoftColor: '#2f7fd3',
  backgroundColor: '#020814',
  surfaceColor: '#071222',
  textColor: '#eff7ff',
  mutedColor: '#9bb3cc',
  slideTitleSize: '2.5',
  slideMessageSize: '1.15',
  overlayOpacity: '0.82',
  tickerDuration: '20',
  announcementCount: '6'
};

const BACKEND_REQUEST_TIMEOUT_MS = 35000;

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), BACKEND_REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error(`Backend did not respond within ${BACKEND_REQUEST_TIMEOUT_MS / 1000} seconds`);
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function fetchBackendData() {
  if (!BACKEND_API_BASE.trim()) {
    return null;
  }

  try {
    const response = await fetchWithTimeout(new URL(BACKEND_DATA_ENDPOINT, BACKEND_API_BASE), {
      cache: 'no-store',
      headers: backendHeaders({ Accept: 'application/json' })
    });

    if (!response.ok) {
      throw new Error(`Backend request failed: HTTP ${response.status}`);
    }

    lastBackendError = null;
    if (response.status === 204) {
      return null;
    }
    return await response.json();
  } catch (error) {
    lastBackendError = error;
    console.warn('Backend fetch failed.', error);
    return null;
  }
}

function buildAnnouncementsFromSlides(slides) {
  return slides.map((slide, index) => ({
    title: slide.title || `Update ${index + 1}`,
    message: slide.message || '',
    note: slide.caption || '',
    imageUrl: slide.imageUrl || '',
    videoUrl: slide.videoUrl || '',
    template: slide.template || 1
  }));
}

function applyDisplaySettings(settings = {}) {
  const theme = { ...defaultSettings, ...settings };
  const root = document.documentElement;
  root.style.setProperty('--accent', theme.accentColor);
  root.style.setProperty('--accent-soft', theme.accentSoftColor);
  root.style.setProperty('--bg', theme.backgroundColor);
  root.style.setProperty('--surface', theme.surfaceColor);
  root.style.setProperty('--text', theme.textColor);
  root.style.setProperty('--muted', theme.mutedColor);
  root.style.setProperty('--overlay-opacity', theme.overlayOpacity);
  root.style.setProperty('--title-size', `${theme.slideTitleSize}rem`);
  root.style.setProperty('--message-size', `${theme.slideMessageSize}rem`);
}

async function loadSlides() {
  if (BACKEND_API_BASE.trim()) {
    const backendData = await fetchBackendData();
    if (Array.isArray(backendData)) {
      return backendData.map(normalizeSlide);
    }
    if (backendData && Array.isArray(backendData.slides)) {
      return backendData.slides.map(normalizeSlide);
    }
  }

  return [];
}

function slidesFromFeed(data) {
  if (Array.isArray(data)) {
    return data;
  }

  for (const key of ['slides', 'items', 'pictures', 'announcements']) {
    if (Array.isArray(data?.[key])) {
      return data[key];
    }
  }

  if (!data || typeof data !== 'object') {
    return [];
  }

  const message = data.slidingText || data['sliding text'] || data.message || data.text || '';
  const videoUrl = data.videoUrl || data.youtubeUrl || data.youtube || data.video || '';
  const imageUrl = data.imageUrl || data.picture || data.image || '';
  const template = data.template || 1;

  return [
    ...(videoUrl ? [{ videoUrl, message, template }] : []),
    ...(imageUrl ? [{ imageUrl, message, template }] : [])
  ];
}

async function loadDisplayData() {
  const backendData = await fetchBackendData();
  const slidingText = backendData?.slidingText || backendData?.['sliding text'] || backendData?.newsText || backendData?.settings?.slidingText || backendData?.settings?.footerNews || '';

  return {
    slides: slidesFromFeed(backendData).flatMap((item) => {
      const slide = normalizeSlide(item);
      if (slide.videoUrl && slide.imageUrl) {
        return [
          { ...slide, imageUrl: '' },
          { ...slide, videoUrl: '' }
        ];
      }
      return [slide];
    }),
    slidingText,
    settings: backendData?.settings || {},
    events: Array.isArray(backendData?.events) ? backendData.events.map(normalizeEvent) : []
  };
}

async function persistSlidesToBackend(slides, settings = {}, events = []) {
  const tickerText = String(settings.footerNews || settings.slidingText || '').trim();
  const payload = {
    slides: slides.map(normalizeSlide),
    announcements: buildAnnouncementsFromSlides(slides),
    events: events.map(normalizeEvent),
    settings: { ...settings, footerNews: tickerText, slidingText: tickerText },
    slidingText: tickerText,
    newsText: tickerText
  };
  let lastError;

  for (const method of ['PUT', 'POST']) {
    try {
      const response = await fetchWithTimeout(new URL(BACKEND_SAVE_ENDPOINT, BACKEND_API_BASE), {
        method,
        cache: 'no-store',
        headers: backendHeaders({ 'Content-Type': 'application/json', Accept: 'application/json' }),
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        await new Promise((resolve) => window.setTimeout(resolve, 500));
        const savedData = await fetchBackendData();
        if (savedData !== null) {
          const savedSlides = Array.isArray(savedData)
            ? savedData.map(normalizeSlide)
            : Array.isArray(savedData.slides)
              ? savedData.slides.map(normalizeSlide)
              : [];
          const contentMatches = JSON.stringify(savedSlides.map((slide) => ({
            title: slide.title,
            message: slide.message,
            imageUrl: slide.imageUrl,
            videoUrl: slide.videoUrl,
            template: slide.template
          }))) === JSON.stringify(payload.slides.map((slide) => ({
            title: slide.title,
            message: slide.message,
            imageUrl: slide.imageUrl,
            videoUrl: slide.videoUrl,
            template: slide.template
          })));

          const savedSettings = savedData?.settings || {};
          const savedEvents = Array.isArray(savedData?.events) ? savedData.events.map(normalizeEvent) : [];
          const eventsMatch = JSON.stringify(savedEvents) === JSON.stringify(payload.events);
          const settingsMatch = ['footerNews', 'slidingText', 'tickerDuration', 'timetableUrl']
            .every((key) => String(savedSettings[key] || '') === String(payload.settings[key] || ''));

          if (contentMatches && eventsMatch && settingsMatch) {
            lastBackendError = null;
            return;
          }
          lastError = new Error(`${method} returned success but the database did not contain the submitted content, events, and settings`);
        } else {
          lastError = new Error(`${method} returned success but the saved feed could not be read back`);
        }
      } else {
        lastError = new Error(`${method} save failed: HTTP ${response.status}`);
      }
    } catch (error) {
      lastError = error;
    }
  }

  lastBackendError = lastError;
  throw lastError || new Error('Backend save failed.');
}

async function initSolatPage() {
  const clock = document.getElementById('solat-clock');
  const gregorianDate = document.getElementById('solat-date');
  const hijriDate = document.getElementById('solat-hijri-date');
  const status = document.getElementById('solat-status');
  const query = new URLSearchParams(window.location.search);
  const eventMode = query.get('eventMode') === '1';

  function updateClock() {
    const now = new Date();
    clock.textContent = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
      timeZone: MALAYSIA_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(now);
    gregorianDate.textContent = new Intl.DateTimeFormat(DISPLAY_DATE_LOCALE, {
      timeZone: MALAYSIA_TIME_ZONE,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(now);
    if (currentPrayerSchedule) {
      updatePrayerCountdown(currentPrayerSchedule);
    }
  }

  function renderSchedule(schedule) {
    const entries = [
      ['fajr', 'Subuh'],
      ['syuruk', 'Syuruk'],
      ['dhuhr', 'Zohor'],
      ['asr', 'Asar'],
      ['maghrib', 'Maghrib'],
      ['isha', 'Isyak']
    ];
    entries.forEach(([key]) => {
      const time = document.querySelector(`.solat-prayer-time[data-prayer="${key}"] time`);
      if (time) {
        time.textContent = String(schedule[key] || '--:--').slice(0, 5);
      }
    });
    hijriDate.textContent = formatHijriDate(schedule.hijri);
    currentPrayerSchedule = schedule;
    updatePrayerCountdown(schedule);
    status.textContent = PRAYER_TIMES_LABEL;
  }

  async function loadSchedule() {
    try {
      renderSchedule(await prayerScheduleForToday());
    } catch (error) {
      status.textContent = 'Prayer times unavailable';
      console.warn('Unable to load the Jom Solat schedule.', error);
    }
  }

  updateClock();
  window.setInterval(updateClock, 1000);
  void loadSchedule();
  window.setInterval(() => void loadSchedule(), 60 * 60 * 1000);

  if (eventMode && query.get('returnTo') === '../index.html') {
    const eventBanner = document.getElementById('solat-event-banner');
    const eventTitle = document.getElementById('solat-event-title');
    const eventImage = document.getElementById('solat-event-image');
    const returnNotice = document.getElementById('solat-return-notice');
    const returnCountdown = document.getElementById('solat-return-countdown');
    const returnAt = Date.now() + 60 * 1000;
    let returnStarted = false;
    returnNotice.hidden = false;

    function updateReturnCountdown() {
      const remaining = Math.max(0, Math.ceil((returnAt - Date.now()) / 1000));
      const minutes = Math.floor(remaining / 60);
      const seconds = remaining % 60;
      returnCountdown.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      if (remaining === 0 && !returnStarted) {
        returnStarted = true;
        window.location.replace('../index.html');
      }
    }

    updateReturnCountdown();
    window.setInterval(updateReturnCountdown, 250);
    const requestedEventId = query.get('eventId');
    let stagedEvent = null;
    try {
      const serializedEvent = window.sessionStorage.getItem('infositemrsm.activeEvent');
      stagedEvent = serializedEvent ? normalizeEvent(JSON.parse(serializedEvent)) : null;
      window.sessionStorage.removeItem('infositemrsm.activeEvent');
    } catch (error) {
      console.warn('Unable to restore the pinned event for Jom Solat.', error);
    }

    function renderEvent(event) {
      if (!event || event.id !== requestedEventId) {
        return;
      }
      eventBanner.hidden = false;
      eventTitle.textContent = event.title;
      const imageUrl = safeHttpsUrl(event.pinnedImageUrl);
      eventBanner.classList.toggle('has-image', Boolean(imageUrl));
      eventImage.hidden = !imageUrl;
      if (imageUrl) {
        eventImage.src = imageUrl;
        eventImage.alt = event.title;
      } else {
        eventImage.removeAttribute('src');
        eventImage.alt = '';
      }
    }

    renderEvent(stagedEvent);
    void loadDisplayData().then((data) => {
      const event = data.events.find((item) => item.id === requestedEventId);
      renderEvent(event);
    });
  }
}

function initMaintenancePage() {
  const clock = document.getElementById('maintenance-clock');
  const date = document.getElementById('maintenance-date');
  function updateMaintenanceClock() {
    const now = new Date();
    clock.textContent = new Intl.DateTimeFormat('en-MY', {
      timeZone: MALAYSIA_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(now);
    date.textContent = new Intl.DateTimeFormat('en-MY', {
      timeZone: MALAYSIA_TIME_ZONE,
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(now);
  }
  updateMaintenanceClock();
  window.setInterval(updateMaintenanceClock, 1000);
}

async function initAdminPage() {
  const videoForm = document.getElementById('slide-form');
  const announcementForm = document.getElementById('announcement-form');
  const settingsForm = document.getElementById('settings-form');
  const slideList = document.getElementById('slide-list');
  const mediaPreview = document.getElementById('media-preview');
  const mediaPreviewTitle = document.getElementById('media-preview-title');
  const mediaPreviewStage = document.getElementById('media-preview-stage');
  const mediaPreviewClose = document.getElementById('media-preview-close');
  const status = document.getElementById('admin-status');
  const importJson = document.getElementById('import-json');
  const footerNewsInput = document.getElementById('footer-news');
  const videoTitleInput = document.getElementById('slide-title');
  const videoMessageInput = document.getElementById('slide-message');
  const videoUrlInput = document.getElementById('slide-video');
  const videoDurationInput = document.getElementById('slide-duration');
  const announcementTitleInput = document.getElementById('announcement-title');
  const announcementMessageInput = document.getElementById('announcement-message');
  const announcementImageInput = document.getElementById('announcement-image');
  const announcementSectionInput = document.getElementById('announcement-section');
  const announcementDurationInput = document.getElementById('announcement-duration');
  const announcementAddToCarouselInput = document.getElementById('announcement-add-to-carousel');
  const tickerDurationInput = document.getElementById('ticker-duration');
  const timetableInput = document.getElementById('timetable-url');
  const eventForm = document.getElementById('event-form');
  const eventTitleInput = document.getElementById('event-title');
  const eventStartsAtInput = document.getElementById('event-starts-at');
  const eventImageUrlInput = document.getElementById('event-image-url');
  const eventList = document.getElementById('event-list');
  const eventSaveButton = document.getElementById('event-save-button');
  const eventCancelButton = document.getElementById('event-cancel-button');

  let slides = [];
  let events = [];
  let editingEventId = '';
  let settings = {
    footerNews: '',
    slidingText: '',
    tickerDuration: '24',
    timetableUrl: ''
  };

  function setStatus(message, state = '') {
    status.textContent = message;
    status.dataset.state = state;
  }

  function updateSlideList() {
    slideList.replaceChildren();
    slides.forEach((slide, index) => {
      const card = document.createElement('div');
      card.className = 'slide-card';
      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = slide.title || `Slide ${index + 1}`;
      const details = document.createElement('span');
      details.textContent = slide.videoUrl ? 'Video' : 'Picture';
      info.append(title, details);

      const actions = document.createElement('div');
      actions.className = 'slide-actions';
      const previewButton = document.createElement('button');
      previewButton.type = 'button';
      previewButton.className = 'button button-secondary';
      previewButton.textContent = 'Preview';
      previewButton.dataset.action = 'preview';
      previewButton.dataset.index = String(index);

      const moveUpButton = document.createElement('button');
      moveUpButton.type = 'button';
      moveUpButton.className = 'button button-secondary';
      moveUpButton.textContent = 'Move up';
      moveUpButton.dataset.action = 'move-up';
      moveUpButton.dataset.index = String(index);
      moveUpButton.disabled = index === 0;

      const moveDownButton = document.createElement('button');
      moveDownButton.type = 'button';
      moveDownButton.className = 'button button-secondary';
      moveDownButton.textContent = 'Move down';
      moveDownButton.dataset.action = 'move-down';
      moveDownButton.dataset.index = String(index);
      moveDownButton.disabled = index === slides.length - 1;

      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'button button-secondary';
      removeButton.textContent = 'Delete';
      removeButton.dataset.action = 'delete';
      removeButton.dataset.index = String(index);

      actions.append(previewButton, moveUpButton, moveDownButton, removeButton);
      card.append(info, actions);
      slideList.appendChild(card);
    });
    if (!slides.length) {
      const empty = document.createElement('p');
      empty.className = 'note';
      empty.textContent = 'No media items in the backend feed.';
      slideList.appendChild(empty);
    }
  }

  function closeMediaPreview() {
    mediaPreviewStage.querySelectorAll('video').forEach((video) => {
      video.pause();
      video.removeAttribute('src');
      video.load();
    });
    mediaPreviewStage.replaceChildren();
    mediaPreview.hidden = true;
  }

  function showMediaPreview(slide) {
    closeMediaPreview();
    mediaPreviewTitle.textContent = slide.title || 'Media preview';
    const videoId = youtubeVideoId(slide.videoUrl);
    const videoUrl = safeHttpsUrl(slide.videoUrl);
    const imageUrl = safeHttpsUrl(slide.imageUrl);
    let media;

    if (videoId) {
      media = document.createElement('iframe');
      media.title = `Preview: ${slide.title || 'YouTube video'}`;
      media.loading = 'lazy';
      media.referrerPolicy = 'strict-origin-when-cross-origin';
      media.allow = 'encrypted-media; picture-in-picture; fullscreen';
      media.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?controls=1&playsinline=1&rel=0`;
    } else if (videoUrl) {
      media = document.createElement('video');
      media.controls = true;
      media.playsInline = true;
      media.preload = 'metadata';
      media.src = videoUrl;
    } else if (imageUrl) {
      media = document.createElement('img');
      media.src = imageUrl;
      media.alt = slide.title || 'Media preview';
    } else {
      setStatus('This media item has no valid HTTPS media URL.', 'error');
      return;
    }

    mediaPreviewStage.replaceChildren(media);
    mediaPreview.hidden = false;
    mediaPreview.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  slideList.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button || !slideList.contains(button)) {
      return;
    }
    const index = Number(button.dataset.index);
    if (!Number.isInteger(index) || index < 0 || index >= slides.length) {
      return;
    }

    if (button.dataset.action === 'preview') {
      showMediaPreview(slides[index]);
      return;
    }
    if (button.dataset.action === 'delete') {
      slides.splice(index, 1);
    } else if (button.dataset.action === 'move-up' && index > 0) {
      [slides[index - 1], slides[index]] = [slides[index], slides[index - 1]];
    } else if (button.dataset.action === 'move-down' && index < slides.length - 1) {
      [slides[index], slides[index + 1]] = [slides[index + 1], slides[index]];
    } else {
      return;
    }
    updateSlideList();
    await saveFeed();
  });
  mediaPreviewClose.addEventListener('click', closeMediaPreview);
  window.addEventListener('pagehide', closeMediaPreview, { once: true });

  function resetEventForm() {
    editingEventId = '';
    eventForm.reset();
    eventSaveButton.textContent = 'Add event';
    eventCancelButton.hidden = true;
  }

  function updateEventList() {
    eventList.replaceChildren();
    if (!events.length) {
      const empty = document.createElement('p');
      empty.className = 'note';
      empty.textContent = 'No scheduled events.';
      eventList.appendChild(empty);
      return;
    }

    events.forEach((event) => {
      const card = document.createElement('div');
      card.className = 'event-card';
      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = event.title;
      const date = document.createElement('span');
      const startsAt = new Date(event.startsAt);
      date.textContent = Number.isFinite(startsAt.getTime())
        ? new Intl.DateTimeFormat('en-MY', {
          timeZone: MALAYSIA_TIME_ZONE,
          dateStyle: 'medium',
          timeStyle: 'short'
        }).format(startsAt)
        : 'Invalid event date';
      info.append(title, date);

      const actions = document.createElement('div');
      actions.className = 'button-row';
      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.className = 'button button-secondary';
      editButton.textContent = 'Edit';
      editButton.addEventListener('click', () => {
        editingEventId = event.id;
        eventTitleInput.value = event.title;
        eventStartsAtInput.value = malaysiaDateTimeInputValue(event.startsAt);
        eventImageUrlInput.value = event.pinnedImageUrl;
        eventSaveButton.textContent = 'Save event';
        eventCancelButton.hidden = false;
        eventTitleInput.focus();
      });

      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'button button-secondary';
      deleteButton.textContent = 'Delete';
      deleteButton.addEventListener('click', async () => {
        events = events.filter((item) => item.id !== event.id);
        if (editingEventId === event.id) {
          resetEventForm();
        }
        updateEventList();
        await saveFeed();
      });

      actions.append(editButton, deleteButton);
      card.append(info, actions);
      eventList.appendChild(card);
    });
  }

  async function saveFeed() {
    setStatus('Saving to backend...');
    try {
      await persistSlidesToBackend(slides, settings, events);
      setStatus('Saved to backend.', 'success');
      updateSlideList();
      updateEventList();
    } catch (error) {
      setStatus(`Save failed: ${error.message}. Check the backend and CORS settings.`, 'error');
    }
  }

  videoForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    slides.push(normalizeSlide({
      title: videoTitleInput.value.trim(),
      message: videoMessageInput.value.trim(),
      videoUrl: videoUrlInput.value.trim(),
      duration: Number(videoDurationInput.value) || 5
    }));
    videoForm.reset();
    videoDurationInput.value = 5;
    updateSlideList();
    await saveFeed();
  });

  announcementForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const title = announcementTitleInput.value.trim();
    const section = announcementSectionInput.value;
    if (!announcementAddToCarouselInput.checked) {
      slides = slides.filter((slide) => String(slide.caption || '').trim().toLowerCase() !== section);
    }
    slides.push(normalizeSlide({
      title,
      message: announcementMessageInput.value.trim() || title,
      imageUrl: announcementImageInput.value.trim(),
      duration: Number(announcementDurationInput.value) || 5,
      caption: section
    }));
    announcementForm.reset();
    announcementDurationInput.value = 5;
    updateSlideList();
    await saveFeed();
  });

  eventForm.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();
    const pinnedImageUrl = eventImageUrlInput.value.trim();
    if (pinnedImageUrl && !safeHttpsUrl(pinnedImageUrl)) {
      setStatus('Pinned picture must be a valid HTTPS URL.', 'error');
      return;
    }

    let startsAt;
    try {
      startsAt = malaysiaIsoFromDateTimeInput(eventStartsAtInput.value);
    } catch (error) {
      setStatus(error.message, 'error');
      return;
    }
    const eventId = editingEventId || `event-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const updatedEvent = normalizeEvent({
      id: eventId,
      title: eventTitleInput.value.trim(),
      startsAt,
      pinnedImageUrl
    });
    events = editingEventId
      ? events.map((item) => item.id === editingEventId ? updatedEvent : item)
      : [...events, updatedEvent];
    events.sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt));
    resetEventForm();
    updateEventList();
    await saveFeed();
  });

  eventCancelButton.addEventListener('click', resetEventForm);

  settingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const timetableUrl = timetableInput.value.trim();
    if (timetableUrl && !safeHttpsUrl(timetableUrl)) {
      setStatus('Timetable embed must be a valid HTTPS URL.', 'error');
      return;
    }
    settings = {
      ...settings,
      footerNews: footerNewsInput.value.trim(),
      slidingText: footerNewsInput.value.trim(),
      tickerDuration: tickerDurationInput.value,
      timetableUrl
    };
    await saveFeed();
  });

  document.getElementById('clear-btn').addEventListener('click', () => videoForm.reset());
  document.getElementById('clear-announcement-btn').addEventListener('click', () => announcementForm.reset());
  const exportButton = document.getElementById('export-btn');
  const importButton = document.getElementById('import-btn');
  if (exportButton && importJson) {
    exportButton.addEventListener('click', () => {
      importJson.value = JSON.stringify({ slides, events, settings }, null, 2);
    });
  }
  if (importButton && importJson) {
    importButton.addEventListener('click', async () => {
      try {
        const parsed = JSON.parse(importJson.value);
        slides = slidesFromFeed(parsed).map(normalizeSlide);
        events = Array.isArray(parsed.events) ? parsed.events.map(normalizeEvent) : events;
        settings = { ...settings, ...(parsed.settings || {}) };
        const tickerText = parsed.slidingText || parsed.newsText || settings.slidingText || settings.footerNews || '';
        settings.footerNews = tickerText;
        settings.slidingText = tickerText;
        updateSlideList();
        updateEventList();
        await saveFeed();
      } catch (error) {
        setStatus(`Import failed: ${error.message}`, 'error');
      }
    });
  }

  const backendData = await fetchBackendData();
  slides = slidesFromFeed(backendData).map(normalizeSlide);
  events = Array.isArray(backendData?.events) ? backendData.events.map(normalizeEvent) : [];
  settings = { ...settings, ...(backendData?.settings || {}) };
  const tickerText = backendData?.slidingText || backendData?.newsText || settings.slidingText || settings.footerNews || '';
  settings.footerNews = tickerText;
  settings.slidingText = tickerText;
  footerNewsInput.value = tickerText;
  tickerDurationInput.value = settings.tickerDuration || 24;
  timetableInput.value = settings.timetableUrl || '';
  updateSlideList();
  updateEventList();
  if (lastBackendError) {
    setStatus(`Could not load backend feed: ${lastBackendError.message}`, 'error');
  } else {
    setStatus(`Loaded ${slides.length} media item${slides.length === 1 ? '' : 's'}.`, 'success');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-school-name]').forEach((element) => {
    element.textContent = DISPLAY_NAME;
  });
  if (document.body.classList.contains('solat-page')) {
    document.title = `Jom Solat | ${DISPLAY_NAME}`;
  } else if (document.body.classList.contains('display-page')) {
    document.title = `${DISPLAY_NAME} | InfoSiteMRSM`;
  }
  if (document.body.classList.contains('display-page')) {
    void initFeedDisplayPage();
    void sendDeviceHeartbeat();
    window.setInterval(() => void sendDeviceHeartbeat(), 60000);
  }
  if (document.body.classList.contains('solat-page')) {
    void initSolatPage();
  }
  if (document.body.classList.contains('maintenance-page')) {
    initMaintenancePage();
  }
  if (document.body.classList.contains('admin-page')) {
    const startManagerPage = () => {
      if (window.SIGNAGE_MANAGER_READY && !window.SIGNAGE_MANAGER_PAGE_STARTED) {
        window.SIGNAGE_MANAGER_PAGE_STARTED = true;
        void initAdminPage();
      }
    };
    window.addEventListener('signage-manager-authenticated', startManagerPage);
    startManagerPage();
  }
});
