const intro = document.querySelector(".intro");
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (intro) {
    let redirected = false;
    let fallbackTimer;

    const redirectToHome = () => {
        if (redirected) {
            return;
        }

        redirected = true;
        window.clearTimeout(fallbackTimer);
        try {
            sessionStorage.setItem("mozzabot-intro-seen", "true");
        } catch (error) {
            // The completion marker in the destination URL handles unavailable storage.
        }

        window.location.replace("/?intro=complete");
    };

    if (prefersReducedMotion) {
        redirectToHome();
    } else {
        intro.addEventListener("animationend", (event) => {
            if (event.target === intro && event.animationName === "intro-exit") {
                redirectToHome();
            }
        });
        fallbackTimer = window.setTimeout(redirectToHome, 2500);
    }
}
