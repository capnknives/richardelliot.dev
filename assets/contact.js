/* Two small buttons: copy the email address, and print the page.
   Both start hidden, so without JavaScript nothing shows that cannot work:
   the mailto link and the browser's own print still do. */
(function () {
  "use strict";

  var copies = document.querySelectorAll("[data-copy-email]");
  for (var i = 0; i < copies.length; i++) setUpCopy(copies[i]);

  function setUpCopy(button) {
    if (!navigator.clipboard || !navigator.clipboard.writeText) return;
    var address = button.getAttribute("data-copy-email");
    var status = button.nextElementSibling && button.nextElementSibling.hasAttribute("data-copy-status")
      ? button.nextElementSibling : null;
    var timer = 0;
    function tell(text) {
      if (!status) return;
      status.textContent = text;
      clearTimeout(timer);
      timer = setTimeout(function () { status.textContent = ""; }, 5000);
    }
    button.hidden = false;
    button.addEventListener("click", function () {
      navigator.clipboard.writeText(address).then(function () {
        tell("Copied " + address + ".");
      }, function () {
        tell("Could not copy. The address is " + address + ".");
      });
    });
  }

  var print = document.querySelector("[data-print]");
  if (print && typeof window.print === "function") {
    print.hidden = false;
    print.addEventListener("click", function () { window.print(); });
  }
})();
