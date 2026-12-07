import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

/** Depth-mesh viewer: a photo draped over a grid displaced by an estimated depth map. Small camera sway, drag to look. */
export function DepthView({ photoUrl, depthUrl }: { photoUrl: string; depthUrl: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!; let raf = 0; let dead = false;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(el.clientWidth, el.clientHeight); el.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = 'none'; renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
    const scene = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(45, el.clientWidth / el.clientHeight, 0.1, 50);
    cam.position.set(0, 0, 2.2);
    const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
    Promise.all([loader.loadAsync(photoUrl), loader.loadAsync(depthUrl)]).then(([tex, dep]) => {
      if (dead) return;
      tex.colorSpace = THREE.SRGBColorSpace;
      const aspect = tex.image.width / tex.image.height;
      const H = 1.6, W = H * aspect;
      const geo = new THREE.PlaneGeometry(W, H, 160, Math.round(160 / aspect));
      const mat = new THREE.ShaderMaterial({
        uniforms: { map: { value: tex }, dmap: { value: dep }, amp: { value: 0.55 } },
        vertexShader: 'uniform sampler2D dmap; uniform float amp; varying vec2 vUv; void main(){ vUv=uv; float d=texture2D(dmap,uv).r; vec3 p=position; p.z=(d-0.5)*amp; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);} ',
        fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main(){ gl_FragColor=texture2D(map,vUv);\n#include <colorspace_fragment>\n}',
      });
      scene.add(new THREE.Mesh(geo, mat));
      cam.position.z = Math.max(2.0, W / 1.3);
      let tx = 0, ty = 0, drag = false, lx = 0, ly = 0;
      const dom = renderer.domElement;
      dom.onpointerdown = (e) => { drag = true; lx = e.clientX; ly = e.clientY; };
      dom.onpointerup = () => { drag = false; };
      dom.onpointermove = (e) => { if (!drag) return; tx = Math.max(-0.45, Math.min(0.45, tx + (e.clientX - lx) / 300)); ty = Math.max(-0.3, Math.min(0.3, ty + (e.clientY - ly) / 300)); lx = e.clientX; ly = e.clientY; };
      const t0 = performance.now();
      const loop = () => {
        const t = (performance.now() - t0) / 1000;
        const sx = drag ? tx : tx + Math.sin(t * 0.8) * 0.18, sy = drag ? ty : ty + Math.sin(t * 0.55) * 0.07;
        cam.position.x = sx * 1.6; cam.position.y = sy * 1.6; cam.lookAt(0, 0, 0);
        renderer.render(scene, cam); raf = requestAnimationFrame(loop);
      };
      loop();
    }).catch(() => {});
    return () => { dead = true; cancelAnimationFrame(raf); renderer.dispose(); renderer.domElement.remove(); };
  }, [photoUrl, depthUrl]);
  return <div ref={ref} className="absolute inset-0" data-testid="depth-view" />;
}
export default DepthView;
