// Standalone submit controller: independent of the shared app startup sequence.
(() => {
  document.addEventListener("click", (event) => {
    const button = event.target && event.target.closest
      ? event.target.closest("#payBtn")
      : null;
    if (!button) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (button.disabled || button.dataset.submitting === "1") return;

    if (typeof window.processPayment !== "function") {
      window.alert("Layanan pemesanan belum siap. Muat ulang halaman dan coba kembali.");
      return;
    }

    button.dataset.submitting = "1";
    Promise.resolve()
      .then(() => window.processPayment())
      .catch((error) => {
        console.error("MEC-USDT swap submission failed:", error);
        const message = "Pesanan belum dapat diproses. Periksa koneksi dan coba kembali.";
        if (typeof window.showElsAlert === "function") {
          window.showElsAlert("Pesanan belum berhasil diproses", message, {
            type: "warning",
            okLabel: "OK"
          });
        } else {
          window.alert(message);
        }
      })
      .finally(() => {
        delete button.dataset.submitting;
      });
  }, true);
})();
