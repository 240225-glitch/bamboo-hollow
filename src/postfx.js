import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.32 },
    uGrain: { value: 0.018 },
    uSat: { value: 1.06 },
    uContrast: { value: 1.05 },
    uLift: { value: 0.012 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uGrain, uSat, uContrast, uLift;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;

      // gentle warm highlights / cool shadows
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c += vec3(0.020, 0.010, -0.008) * smoothstep(0.35, 1.0, l);
      c += vec3(-0.008, 0.002, 0.012) * (1.0 - smoothstep(0.0, 0.4, l));

      c = mix(vec3(l), c, uSat);
      c = (c - 0.5) * uContrast + 0.5;
      c += uLift * (1.0 - l);

      float vig = smoothstep(1.05, 0.28, length((vUv - 0.5) * vec2(1.18, 1.0)));
      c *= mix(1.0, vig, uVignette);

      float n = hash(vUv * 1024.0 + fract(uTime) * 71.3) - 0.5;
      c += n * uGrain;

      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }
  `,
};

export function createPostFX(renderer, scene, camera) {
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const gtao = new GTAOPass(scene, camera, size.x, size.y);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 0.92;
  gtao.updateGtaoMaterial({
    radius: 0.42,
    distanceExponent: 1.2,
    thickness: 1.2,
    scale: 1.0,
    samples: 12,
    distanceFallOff: 1.0,
    screenSpaceRadius: false,
  });
  composer.addPass(gtao);

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.14, 0.5, 0.95);
  composer.addPass(bloom);

  const output = new OutputPass();
  composer.addPass(output);

  const grade = new ShaderPass(GradeShader);
  grade.renderToScreen = true;
  composer.addPass(grade);

  const state = { quality: "high" };

  function setQuality(name) {
    state.quality = name;
    gtao.enabled = name === "high";
    bloom.enabled = name !== "low";
    bloom.strength = name === "high" ? 0.3 : 0.16;
    grade.material.uniforms.uGrain.value = name === "low" ? 0.008 : 0.016;
    grade.material.uniforms.uVignette.value = name === "low" ? 0.24 : 0.32;
  }

  function setSize(w, h) {
    composer.setSize(w, h);
  }

  function render(time) {
    grade.material.uniforms.uTime.value = time;
    composer.render();
  }

  return { composer, gtao, bloom, grade, setQuality, setSize, render, state };
}
