// In-browser depth estimation (Depth Anything small, Apache-2.0, via transformers.js). Runs on the agent's own device. No account, no server GPU.
let pipe: any = null;
export async function estimateDepthPng(photoUrl: string, onStatus?: (s: string) => void): Promise<string> {
  if (!pipe) {
    onStatus?.('Loading depth model (first time ~30 MB)…');
    const tf: any = await import('@huggingface/transformers');
    tf.env.allowLocalModels = false;
    tf.env.backends.onnx.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/';
    let device = 'wasm'; try { if ((navigator as any).gpu && (await (navigator as any).gpu.requestAdapter())) device = 'webgpu'; } catch { /* wasm */ }
    try { pipe = await tf.pipeline('depth-estimation', 'Xenova/depth-anything-small-hf', { device }); }
    catch { pipe = await tf.pipeline('depth-estimation', 'Xenova/depth-anything-small-hf', { device: 'wasm' }); }
  }
  onStatus?.('Estimating depth…');
  const out = await pipe(photoUrl);
  const d = out.depth; // RawImage, 1 channel
  const w = d.width, h = d.height, ch = d.channels || 1;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!; const im = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const v = d.data[i * ch]; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  ctx.putImageData(im, 0, 0);
  const k = Math.min(1, 512 / Math.max(w, h));
  const o = document.createElement('canvas'); o.width = Math.round(w * k); o.height = Math.round(h * k);
  const oc = o.getContext('2d')!; oc.imageSmoothingQuality = 'high'; oc.drawImage(c, 0, 0, o.width, o.height);
  return o.toDataURL('image/jpeg', 0.92).split(',')[1];
}
