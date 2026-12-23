// Bodycam / analog FPV görüntüsü: hazır kare bükülür (balıkgözü), renkleri solar, üstüne parazit biner.
// Neden kareyi kopyalıyoruz: sahneyi başka bir hedefe çizmek bütün malzemeleri yeniden derletirdi; uçuş
// ortasında kamera değişince ekran donar, failsafe motoru keserdi. Kopyada sahnenin çizim yolu hiç değişmez.
import * as THREE from './three.module.min.js';

export function bodycamKur(cizici) {
  let doku = null;
  const b = new THREE.Vector2(), sahne = new THREE.Scene(), kam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const u = {a: {value: null}, uOran: {value: new THREE.Vector2(1, 1)}, uT: {value: 0}, uBoz: {value: 0}, uAcik: {value: 1}};
  const m = new THREE.ShaderMaterial({uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 v; uniform sampler2D a; uniform vec2 uOran; uniform float uT; uniform float uBoz; uniform float uAcik;
      float r(vec2 p){ p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31 + p.y * 3.7); }
      void main(){
        vec2 q = (v - 0.5) * 2.0; float r2 = dot(q * uOran, q * uOran);              // köşede 1
        float bant = floor(v.y * 48.0), kare = floor(uT * 18.0);
        float kay = (r(vec2(bant, kare)) - 0.5) * step(1.0 - uBoz * 0.75, r(vec2(bant + 7.0, kare + 3.0))) * 0.16 * uBoz;     // kopan satırlar
        vec2 bk = q * (1.0 - 0.34 * (1.0 - r2)) * 0.5 + 0.5 + vec2(kay, 0.0), ay = q * (0.0035 * r2 + 0.010 * uBoz);
        vec3 c = vec3(texture2D(a, bk + ay).r, texture2D(a, bk).g, texture2D(a, bk - ay).b);
        float l = dot(c, vec3(0.30, 0.59, 0.11));
        c = mix(vec3(l), c, 0.82) * vec3(0.97, 1.02, 0.96); c = mix(c, c * c * (3.0 - 2.0 * c), 0.55);                          // soluk renk, sert kontrast
        float g = r(gl_FragCoord.xy + fract(uT) * vec2(311.0, 173.0)) - 0.5;
        c += g * (0.07 + 0.30 * uBoz);
        c *= 0.97 + 0.03 * sin(v.y * 900.0);
        c += vec3(0.10) * uBoz * smoothstep(0.06, 0.0, abs(fract(v.y + uT * 0.35) - 0.5));                                      // yukarı kayan parazit çizgisi
        float kar = smoothstep(0.7, 1.0, uBoz); c = mix(c, vec3(0.10 + 0.42 * (g + 0.5)) * vec3(0.92, 1.0, 1.04), kar * 0.92);    // görüntü koptu: karıncalanma
        c *= 1.0 - 0.75 * smoothstep(0.45, 1.05, r2);
        gl_FragColor = vec4(mix(texture2D(a, v).rgb, c, uAcik), 1.0);
      }`});
  const levha = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  levha.frustumCulled = false; sahne.add(levha);
  return {
    // boz: 0 temiz, 1 görüntü yok. acik = false: kareyi olduğu gibi bırakır (gölgelendirici önceden derlensin diye).
    ciz(gecen, boz, acik = true) {
      cizici.getDrawingBufferSize(b);
      if (!doku || doku.image.width !== b.x || doku.image.height !== b.y) {
        doku?.dispose();
        doku = new THREE.FramebufferTexture(b.x, b.y);
        doku.minFilter = doku.magFilter = THREE.LinearFilter;
        u.a.value = doku;
      }
      cizici.copyFramebufferToTexture(doku);
      const uz = Math.hypot(b.x, b.y); u.uOran.value.set(b.x / uz, b.y / uz);
      u.uT.value = (u.uT.value + gecen) % 60; u.uBoz.value = boz; u.uAcik.value = acik ? 1 : 0;
      const oto = cizici.autoClear; cizici.autoClear = false;
      cizici.render(sahne, kam);
      cizici.autoClear = oto;
    },
  };
}
