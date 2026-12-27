(() => {
    const dismissalKey = "pinkoc_christmas_banner_dismissed";
    let banner;

    function isDismissed() {
        try {
            return sessionStorage.getItem(dismissalKey) === "true";
        } catch (error) {
            if (error instanceof DOMException && error.name === "SecurityError") {
                console.warn("Christmas banner dismissal could not be restored because session storage is unavailable.");
                return false;
            }
            throw error;
        }
    }

    function createBanner() {
        if (banner || isDismissed()) {
            return;
        }

        banner = document.createElement("div");
        banner.id = "christmas-banner";
        banner.setAttribute("role", "region");
        banner.setAttribute("aria-label", "圣诞节祝福");

        const message = document.createElement("span");
        message.id = "christmas-banner-message";
        message.textContent = "圣诞节快乐！";

        const closeButton = document.createElement("button");
        closeButton.id = "christmas-banner-close";
        closeButton.type = "button";
        closeButton.setAttribute("aria-label", "关闭圣诞横幅");
        closeButton.textContent = "×";
        closeButton.addEventListener("click", () => {
            try {
                sessionStorage.setItem(dismissalKey, "true");
            } catch (error) {
                if (error instanceof DOMException && error.name === "SecurityError") {
                    console.warn("Christmas banner dismissal could not be saved because session storage is unavailable.");
                } else {
                    throw error;
                }
            }
            banner.remove();
            banner = undefined;
        });

        banner.append(message, closeButton);
        document.body.prepend(banner);
    }

    function handleHardRefresh(event) {
        const key = event.key.toLowerCase();
        const isHardRefresh = (key === "f5" && (event.ctrlKey || event.shiftKey))
            || (key === "r" && event.shiftKey && (event.ctrlKey || event.metaKey));

        if (!isHardRefresh) {
            return;
        }

        try {
            sessionStorage.removeItem(dismissalKey);
        } catch (error) {
            if (error instanceof DOMException && error.name === "SecurityError") {
                console.warn("Christmas banner dismissal could not be cleared because session storage is unavailable.");
            } else {
                throw error;
            }
        }
        createBanner();
    }

    if (!isDismissed()) {
        createBanner();
    }
    window.addEventListener("keydown", handleHardRefresh, true);
})();
