import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  CustomBlending,
  GLSL3,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  Texture,
  Vector2,
  Vector4,
} from "three";
import vertexShader from "../../shaders/projectReveal.vert";
import fragmentShader from "../../shaders/projectReveal.frag";

const SECONDS = 2.1;
const START = 0.82; // reveals once its top edge is this far up the screen
const HANDOVER = 0.5; // seconds the plane stays under the fading in DOM image

async function createTexture(image) {
  await image.decode();
  // Decodes off the main thread where the browser can
  const source = window.createImageBitmap ? await createImageBitmap(image).catch(() => image) : image;
  const texture = new Texture(source);
  texture.flipY = false;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Reveals the project images. Each is drawn in WebGL while it appears and then
 * handed over to the DOM image, so nothing is left to draw afterwards.
 */
export function createProjects(renderer, shared) {
  const group = new Group();
  const quad = new BufferGeometry();
  quad.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 0, 1, 1]), 2));
  quad.setIndex([0, 1, 2, 2, 1, 3]);

  const create = (element, index) => {
    const uniforms = {
      uImage: { value: null },
      uRect: { value: new Vector4() },
      uCover: { value: new Vector2(1, 1) },
      uResolution: shared.resolution,
      uProgress: { value: 0 },
      uTime: shared.time,
      uSeed: { value: index * 1.37 + 0.5 },
    };
    const mesh = new Mesh(
      quad,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader,
        fragmentShader,
        uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      })
    );
    mesh.frustumCulled = false;
    mesh.visible = false;
    group.add(mesh);
    element.classList.add("is-waiting");
    return { element, mesh, uniforms, image: element.querySelector("img"), state: "idle", seconds: 0, aspect: 1 };
  };

  let waiting = [...document.querySelectorAll(".img-container")].map(create);
  renderer.compile(group, new Camera()); // now, not in the middle of scrolling

  const finish = (project) => {
    project.element.classList.remove("is-waiting");
    project.state = "done";
  };

  let loading = false; // one at a time, so uploads never pile up in a frame

  const load = async (project) => {
    loading = true;
    project.state = "loading";
    project.image.loading = "eager";
    try {
      const texture = await createTexture(project.image);
      project.aspect = texture.image.width / texture.image.height;
      renderer.initTexture(texture);
      project.uniforms.uImage.value = texture;
      project.state = "ready";
    } catch {
      finish(project); // show whatever the DOM makes of it
    }
    loading = false;
  };

  const remove = (project) => {
    group.remove(project.mesh);
    project.mesh.material.dispose();
    const texture = project.uniforms.uImage.value;
    texture?.image.close?.();
    texture?.dispose();
    waiting = waiting.filter((other) => other !== project);
  };

  return {
    group,

    update(dt, height) {
      for (const project of waiting) {
        const { element, mesh, uniforms } = project;
        const rect = element.getBoundingClientRect();
        if (project.state === "idle" && !loading && rect.top < height * 2.5 && rect.bottom > -height) load(project);
        if (project.state === "ready" && rect.width && rect.top < height * START && rect.bottom > height * 0.1) {
          project.state = "revealing";
        }
        if (project.state === "revealing" || (project.state === "done" && mesh.visible)) {
          project.seconds += dt;
          mesh.visible = true;
          uniforms.uRect.value.set(rect.left, rect.top, rect.width, rect.height);
          const stretch = rect.width / rect.height / project.aspect;
          uniforms.uCover.value.set(Math.min(1, stretch), Math.min(1, 1 / stretch));
          const t = Math.min(1, project.seconds / SECONDS);
          uniforms.uProgress.value = t * (1.25 - 0.25 * t); // eases out a little
          if (t === 1 && project.state === "revealing") finish(project);
        }
        if (project.state === "done" && (!mesh.visible || project.seconds > SECONDS + HANDOVER)) remove(project);
      }
    },
  };
}
