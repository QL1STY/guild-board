// The first thing tried on the phone: Keep, the camera, vibration and the back button. No build step: the bridge
// puts the plugins on window.Capacitor.Plugins.
(function () {
  "use strict";
  const { Keep, App } = window.Capacitor.Plugins;
  const byId = (id) => document.getElementById(id);
  const say = (id, text) => { byId(id).textContent = text; };
  const on = (id, id_out, action) => byId(id).addEventListener("click", () => {
    Promise.resolve().then(action).catch((error) => say(id_out, "Failed: " + (error && (error.name + " " + error.message))));
  });

  async function read() {
    const { value } = await Keep.get();
    say("keep", value === null ? "Nothing is kept (value: null)." : "Kept: " + value);
  }

  on("keep-get", "keep", read);
  on("keep-set", "keep", async () => {
    const random = crypto.getRandomValues(new Uint8Array(8));
    await Keep.set({ value: "check-" + Array.from(random, (byte) => byte.toString(16).padStart(2, "0")).join("") });
    await read();
  });
  on("keep-clear", "keep", async () => { await Keep.clear(); await read(); });
  read().catch((error) => say("keep", "Failed: " + error.message));

  let stream = null;
  function close() {
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    byId("video").srcObject = null;
    say("camera", "Closed.");
  }
  on("camera-on", "camera", async () => {
    close();
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    byId("video").srcObject = stream;
    const settings = stream.getVideoTracks()[0].getSettings();
    say("camera", "Open: " + settings.width + " x " + settings.height);
  });
  on("camera-off", "camera", close);

  // As the app itself does it (web/src/phone/motion.ts).
  on("vibrate", "haptics", () => say("haptics", navigator.vibrate(300) ? "Asked to vibrate." : "Refused."));
  on("tap", "haptics", () => say("haptics", navigator.vibrate(12) ? "Asked for a tap." : "Refused."));

  let presses = 0;
  App.addListener("backButton", () => {
    presses += 1;
    if (presses > 1) App.exitApp();
    else say("back", "Back pressed once. Press again to leave.");
  });
})();
