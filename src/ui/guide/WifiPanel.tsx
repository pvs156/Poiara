/** The Wi-Fi step: what the phone shows. */
export function WifiPanel() {
  return (
    <div className="phone" aria-label="What you'll see on your phone">
      <div className="phone-row">Wi-Fi</div>
      <div className="phone-row on">Poiara-Setup…</div>
      <div className="phone-page">
        <strong>WiFiManager</strong>
        <span className="phone-btn">Configure WiFi</span>
        <small>Pick your network, type its password here, then Save.</small>
      </div>
    </div>
  );
}
