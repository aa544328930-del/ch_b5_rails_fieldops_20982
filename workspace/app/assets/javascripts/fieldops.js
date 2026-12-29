// Baseline client controller (contains intentional cross-device defects R3 & R4):
// - R3: Turbo Frame partial update swaps #inspections_list DOM without syncing URL via history.pushState.
// - R4: No localStorage draft auto-save/recovery or offline submit guard on /inspections/new.
(function () {
  function fetchFrame(targetUrl) {
    return fetch(targetUrl, {
      headers: { "X-Requested-With": "XMLHttpRequest" }
    })
      .then(function (resp) {
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        return resp.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var nextFrame = doc.getElementById("inspections_list");
        var currentFrame = document.getElementById("inspections_list");
        if (nextFrame && currentFrame) {
          currentFrame.innerHTML = nextFrame.innerHTML;
        }
      });
  }

  document.addEventListener("submit", function (event) {
    var form = event.target;
    if (form && form.id === "filter-form") {
      event.preventDefault();
      var params = new URLSearchParams(new FormData(form));
      var url = form.action + "?" + params.toString();
      fetchFrame(url);
    }
  });

  document.addEventListener("click", function (event) {
    var link = event.target.closest("#inspections_list a.page-link");
    if (link) {
      event.preventDefault();
      fetchFrame(link.href);
    }
  });
})();
