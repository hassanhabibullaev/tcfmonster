(function () {
    var lang = null;
    try {
        lang = localStorage.getItem("lang");
    }
    catch (e) { }
    if (lang !== "fr")
        document.documentElement.setAttribute("data-lang-pending", "");
})();
