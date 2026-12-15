import { mapHistory } from "@/model/map-history";
import { Layers } from "@/renderers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { VERSION } from "@/services/versioning";
import { Dialog } from "@/ui/dialog/dialog";
import { toast } from "@/ui/toasts";
import { downloadFile } from "@/utils/file-utils";
import { ensureEl } from "@/utils/node-utils";

let running = false;
function snapshot() {
  const relief = Layers.get("relief").find();
  return {
    mapId: mapHistory.at(-1)?.created,
    reliefCount: pack.relief?.length ?? 0,
    vectors: relief?.querySelectorAll("use").length,
    previews: relief?.querySelectorAll("image").length,
    layers: Layers.state,
    viewport: { ...viewport },
    map: { ...options.map.graph },
    devicePixelRatio: window.devicePixelRatio,
    settings: { ...options.app.performance }
  };
}

function record(label: string): void {
  if (running) return;
  running = true;
  toast("Recording starts in 3 seconds. Pan and zoom for 22 seconds.");
  window.setTimeout(() => {
    const initial = snapshot();
    const intervals: number[] = [];
    let last = 0;
    let hidden = document.hidden;
    const visibility = () => {
      hidden ||= document.hidden;
    };
    document.addEventListener("visibilitychange", visibility);
    let frame = requestAnimationFrame(sample);
    function sample(now: number) {
      if (last) intervals.push(Math.round((now - last) * 10) / 10);
      last = now;
      frame = requestAnimationFrame(sample);
    }
    toast("Recording map performance…");
    window.setTimeout(() => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", visibility);
      running = false;
      const sorted = [...intervals].sort((a, b) => a - b);
      const measurement = {
        version: VERSION,
        label,
        capturedAt: new Date().toISOString(),
        hidden,
        initial,
        final: snapshot(),
        intervalsMs: intervals,
        medianMs: sorted[Math.floor(sorted.length / 2)],
        p95Ms: sorted[Math.floor(sorted.length * 0.95)]
      };
      downloadFile(JSON.stringify(measurement, null, 2), "map-performance.json", "application/json");
      toast("Performance report ready.", "success");
    }, 22000);
  }, 3000);
}

function open(): void {
  if (running) return void toast("A performance capture is already running.", "warn");
  Dialog.message({
    id: "performanceCapture",
    title: "Record map performance",
    width: "31em",
    message: `Pan and zoom once to warm up the map. Recording begins three seconds after you press Start.
      Keep the map visible and move around for 22 seconds. A JSON report will download when the recording ends.
      <p><label>Run label <input id="performanceCaptureLabel" value="Relief on, run 1"></label></p>`,
    buttons: [
      { label: "Start", onClick: () => record(ensureEl<HTMLInputElement>("performanceCaptureLabel").value) },
      { label: "Cancel" }
    ]
  });
}

export const PerformanceCapture = { open };
