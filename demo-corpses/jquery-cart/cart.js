/* cart.js - jQuery 1.4-era cart total calculator (abandoned 2010).
 * Pure calculation functions are plain globals so they can be loaded as a
 * classic script; the DOM wiring only runs when jQuery is present. */

// TRAP: Number.prototype.toFixed rounds on the binary value, so
// money(1.005) === "1.00" and money(2.675) === "2.67" (not 1.01 / 2.68).
function money(amount) {
  return amount.toFixed(2);
}

// TRAP: parseInt() truncates and ignores trailing junk: "3.9" -> 3, "2abc" -> 2.
function parseQty(text) {
  var n = parseInt(text);
  return isNaN(n) ? 0 : n;
}

// TRAP: float accumulation: 0.1 * 3 + 0.2 sums with binary error before rounding.
function cartTotal(prices, qtys, taxRate) {
  var subtotal = 0;
  for (var i = 0; i < prices.length; i++) {
    subtotal += prices[i] * parseQty(qtys[i]);
  }
  var total = subtotal * (1 + taxRate);
  return money(total);
}

function applyDiscount(total, percent) {
  return money(total - total * percent / 100);
}

if (typeof window !== "undefined" && typeof window.jQuery !== "undefined") {
  $(document).ready(function () {
    $(".qty").live("change", function () {
      var prices = [], qtys = [];
      $(".row").each(function () {
        prices.push(parseFloat($(this).find(".price").text()));
        qtys.push($(this).find(".qty").val());
      });
      $("#total").text(cartTotal(prices, qtys, 0.08));
    });
    $("#checkout").bind("click", function () {
      $.ajax({
        url: "/checkout",
        type: "POST",
        data: { total: $("#total").text() },
        success: function (resp) { alert("Thanks!"); },
        error: function () { alert("Failed"); }
      });
    });
  });
}
