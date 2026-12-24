/** The Wi-Fi step: what the phone shows. The words are the setup page's own (firmware/poiara/mod_wifi.h). */
export function WifiPanel() {
  return (
    <div className="phone" aria-label="What you'll see on your phone">
      <div className="phone-row">Wi-Fi</div>
      <div className="phone-row on">Poiara-Setup…</div>
      <div className="phone-page">
        <strong>Connect your bot to Wi-Fi</strong>
        <small>Pick your home Wi-Fi and type its password.</small>
        <span className="phone-btn">Connect</span>
      </div>
    </div>
  );
}
