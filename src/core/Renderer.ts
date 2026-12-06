import * as THREE from 'three';
import type { GameSettings } from '../config/gameConfig';

const POST_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const POST_FRAGMENT = /* glsl */ `
  precision mediump float;
  uniform sampler2D uTexture;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uDither;
  uniform float uGrain;
  uniform float uVignette;
  uniform float uScanlines;
  uniform float uRage;
  uniform float uRageFlash;
  varying vec2 vUv;

  float bayer4(vec2 fragCoord) {
    vec2 p = floor(mod(fragCoord, 4.0));
    float x = p.x;
    float y = p.y;
    if (y < 1.0) {
      if (x < 1.0) return 0.0 / 16.0;
      if (x < 2.0) return 8.0 / 16.0;
      if (x < 3.0) return 2.0 / 16.0;
      return 10.0 / 16.0;
    } else if (y < 2.0) {
      if (x < 1.0) return 12.0 / 16.0;
      if (x < 2.0) return 4.0 / 16.0;
      if (x < 3.0) return 14.0 / 16.0;
      return 6.0 / 16.0;
    } else if (y < 3.0) {
      if (x < 1.0) return 3.0 / 16.0;
      if (x < 2.0) return 11.0 / 16.0;
      if (x < 3.0) return 1.0 / 16.0;
      return 9.0 / 16.0;
    }
    if (x < 1.0) return 15.0 / 16.0;
    if (x < 2.0) return 7.0 / 16.0;
    if (x < 3.0) return 13.0 / 16.0;
    return 5.0 / 16.0;
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    vec3 color = texture2D(uTexture, vUv).rgb;

    // The scene is authored in linear space. Encode for display before the
    // retro grade so the night reads as moonlit rather than crushed black.
    color = pow(max(color, 0.0), vec3(1.0 / 2.2));
    color += vec3(0.004, 0.006, 0.012);

    // Muted cold fantasy grade: moonlit blue shadows, near-monochrome mids.
    float luminance = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(vec3(luminance), color, 0.82);
    color *= vec3(0.86, 0.94, 1.08);
    color = (color - 0.47) * 1.09 + 0.46;
    color = max(color, 0.0);

    if (uDither > 0.5) {
      float levels = 22.0;
      float threshold = bayer4(gl_FragCoord.xy) - 0.5;
      color = floor(color * levels + 0.5 + threshold * 0.9) / levels;
    }

    if (uGrain > 0.5) {
      float grain = hash(gl_FragCoord.xy + vec2(uTime * 71.3, uTime * 41.7));
      color += (grain - 0.5) * 0.032;
    }

    if (uVignette > 0.5) {
      vec2 d = (vUv - 0.5) * vec2(1.05, 0.92);
      float vig = 1.0 - smoothstep(0.25, 0.72, length(d)) * 0.55;
      color *= vig;
    }

    float rageEdge = smoothstep(0.21, 0.68, length(vUv - 0.5));
    vec3 bloodGrade = vec3(luminance * 1.18 + 0.07, luminance * 0.34, luminance * 0.27);
    color = mix(color, bloodGrade, uRage * 0.13);
    color = mix(color, vec3(0.14, 0.016, 0.023), uRage * rageEdge * 0.34);
    color = mix(color, vec3(0.42, 0.05, 0.04), uRageFlash * 0.15);

    if (uScanlines > 0.5) {
      float line = mod(gl_FragCoord.y, 2.0);
      color *= mix(0.9, 1.0, line);
    }

    // slight blue lift in the deepest blacks so the forest never crushes
    color = max(color, vec3(0.012, 0.018, 0.026));
    gl_FragColor = vec4(color, 1.0);
  }
`;

export class RetroRenderer {
  readonly renderer: THREE.WebGLRenderer;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly postScene = new THREE.Scene();
  private readonly postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly postMaterial: THREE.ShaderMaterial;
  private readonly canvas: HTMLCanvasElement;
  private width = 640;
  private height = 360;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    THREE.ColorManagement.enabled = false;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x05070a, 1);
    this.renderer.autoClear = false;

    this.target = new THREE.WebGLRenderTarget(this.width, this.height, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    this.target.texture.colorSpace = THREE.LinearSRGBColorSpace;

    this.postMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTexture: { value: this.target.texture },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uTime: { value: 0 },
        uDither: { value: 1 },
        uGrain: { value: 1 },
        uVignette: { value: 1 },
        uScanlines: { value: 0 },
        uRage: { value: 0 },
        uRageFlash: { value: 0 },
      },
      vertexShader: POST_VERTEX,
      fragmentShader: POST_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMaterial);
    quad.frustumCulled = false;
    this.postScene.add(quad);

    const initialHeight = 360;
    this.setResolution(initialHeight);
  }

  setResolution(internalHeight: number): void {
    const safeHeight = Math.max(240, Math.min(720, Math.round(internalHeight)));
    this.height = safeHeight;
    this.width = Math.round((safeHeight * 16) / 9);
    this.renderer.setSize(this.width, this.height, false);
    this.canvas.style.imageRendering = 'pixelated';
    this.target.setSize(this.width, this.height);
    this.postMaterial.uniforms.uResolution.value.set(this.width, this.height);
  }

  applySettings(settings: GameSettings): void {
    if (this.height !== settings.resolution) this.setResolution(settings.resolution);
    this.postMaterial.uniforms.uDither.value = settings.dither ? 1 : 0;
    this.postMaterial.uniforms.uGrain.value = settings.grain ? 1 : 0;
    this.postMaterial.uniforms.uVignette.value = settings.vignette ? 1 : 0;
    this.postMaterial.uniforms.uScanlines.value = settings.scanlines ? 1 : 0;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, elapsed: number, rage = false, ragePulse = 0): void {
    const uniform = this.postMaterial.uniforms.uRage;
    uniform.value += ((rage ? 1 : 0) - uniform.value) * 0.16;
    this.postMaterial.uniforms.uRageFlash.value = ragePulse * ragePulse;
    this.postMaterial.uniforms.uTime.value = elapsed;
    this.renderer.setRenderTarget(this.target);
    this.renderer.clear(true, true, false);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.clear(true, true, false);
    this.renderer.render(this.postScene, this.postCamera);
  }

  get aspect(): number {
    return this.width / this.height;
  }

  dispose(): void {
    this.target.dispose();
    this.postMaterial.dispose();
    this.renderer.dispose();
  }
}
