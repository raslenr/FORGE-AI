import { useEffect, useRef } from "react";
import * as THREE from "three";
import "./ai-universe.css";

type Agent = {
  short: string;
  label: string;
  role: string;
  x: string;
  y: string;
};

const agents: Agent[] = [
  { short: "GA", label: "Growth", role: "Growth intelligence", x: "18%", y: "22%" },
  { short: "ADMIN", label: "Admin", role: "You stay in control", x: "49%", y: "9%" },
  { short: "CMO", label: "Strategy", role: "Chief marketing officer", x: "78%", y: "22%" },
  { short: "BS", label: "Insights", role: "Market intelligence", x: "89%", y: "49%" },
  { short: "SM", label: "Brand", role: "Social media", x: "75%", y: "76%" },
  { short: "CD", label: "Creative", role: "Creative direction", x: "50%", y: "88%" },
  { short: "SC", label: "SEO & Content", role: "Search and content", x: "24%", y: "77%" },
  { short: "PM", label: "Performance", role: "Performance marketing", x: "12%", y: "49%" },
];



export default function AIUniverse3D() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
        stencil: false,
        depth: true,
      });
    } catch {
      host.classList.add("webgl-fallback");
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 0, 8.6);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    host.prepend(renderer.domElement);

    scene.add(new THREE.AmbientLight(0x8dbdff, 1.45));

    const key = new THREE.PointLight(0x168aff, 95, 18);
    key.position.set(2.8, 3.4, 4.5);
    scene.add(key);

    const cyan = new THREE.PointLight(0x00dfff, 85, 16);
    cyan.position.set(-3.8, -1.4, 3.2);
    scene.add(cyan);

    const rim = new THREE.PointLight(0x174dff, 110, 18);
    rim.position.set(0, 3.8, -2.2);
    scene.add(rim);

    const orbitGroup = new THREE.Group();
    scene.add(orbitGroup);

    const makeOrbit = (rx: number, ry: number, rotation: THREE.Euler, opacity: number) => {
      const points: THREE.Vector3[] = [];
      for (let i = 0; i < 240; i++) {
        const a = (i / 240) * Math.PI * 2;
        points.push(new THREE.Vector3(Math.cos(a) * rx, Math.sin(a) * ry, 0));
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = new THREE.LineBasicMaterial({
        color: 0x087dff,
        transparent: true,
        opacity,
      });
      const line = new THREE.LineLoop(geometry, material);
      line.rotation.copy(rotation);
      orbitGroup.add(line);
    };

    makeOrbit(3.35, 1.9, new THREE.Euler(0.22, 0.1, -0.12), 0.38);
    makeOrbit(2.95, 1.58, new THREE.Euler(-0.28, 0.18, 0.16), 0.28);
    makeOrbit(2.52, 1.28, new THREE.Euler(0.48, -0.22, -0.2), 0.2);

    const nodePositions: THREE.Vector3[] = [];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      nodePositions.push(new THREE.Vector3(Math.cos(a) * 3.22, Math.sin(a) * 1.82, 0));
    }
    const nodeGeometry = new THREE.BufferGeometry().setFromPoints(nodePositions);
    const nodeMaterial = new THREE.PointsMaterial({
      color: 0x16dfff,
      size: 0.045,
      transparent: true,
      opacity: 0.95,
      sizeAttenuation: true,
    });
    const nodes = new THREE.Points(nodeGeometry, nodeMaterial);
    nodes.rotation.set(0.22, 0.1, -0.12);
    orbitGroup.add(nodes);

    const particleCount = 150;
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const radius = 2.0 + Math.random() * 2.0;
      const angle = Math.random() * Math.PI * 2;
      particlePositions[i * 3] = Math.cos(angle) * radius;
      particlePositions[i * 3 + 1] = Math.sin(angle) * radius * 0.58;
      particlePositions[i * 3 + 2] = (Math.random() - 0.5) * 1.2;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    const particleMaterial = new THREE.PointsMaterial({
      color: 0x159dff,
      size: 0.018,
      transparent: true,
      opacity: 0.62,
      sizeAttenuation: true,
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pointer = { x: 0, y: 0 };
    const onPointerMove = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    host.addEventListener("pointermove", onPointerMove, { passive: true });

    const resize = () => {
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      camera.aspect = width / height;
      camera.position.z = width < 560 ? 10.6 : width < 900 ? 9.5 : 8.6;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    let frame = 0;
    let animationId = 0;
    const animate = () => {
      animationId = requestAnimationFrame(animate);
      if (!reducedMotion) {
        frame += 0.006;
        orbitGroup.rotation.z = Math.sin(frame * 0.18) * 0.025;
        particles.rotation.z += 0.00035;
        camera.position.x += (pointer.x * 0.16 - camera.position.x) * 0.025;
        camera.position.y += (-pointer.y * 0.11 - camera.position.y) * 0.025;
        camera.lookAt(0, 0, 0);
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animationId);
      resizeObserver.disconnect();
      host.removeEventListener("pointermove", onPointerMove);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="hero-visual ai-universe-visual" ref={mountRef} aria-label="Interactive 3D 1click AI workforce universe">
      <img
        className="universe-core-image"
        src="/images/oneclick-core.png"
        alt="1click blue metallic interwoven core"
        draggable={false}
      />
      <div className="universe-vignette" />
      <div className="universe-cards">
        {agents.map((agent) => (
          <button
            type="button"
            className={`universe-card${agent.short === "ADMIN" ? " universe-card-admin" : ""}`}
            style={{ left: agent.x, top: agent.y }}
            key={agent.short}
            aria-label={`${agent.label}: ${agent.role}`}
            onClick={(event) => {
              const target = event.currentTarget;
              target.classList.toggle("is-selected");
            }}
          >
            <span className="universe-card-icon">{agent.short === "ADMIN" ? "◎" : agent.short}</span>
            <strong>{agent.label}</strong>
            <small>{agent.role}</small>
          </button>
        ))}
      </div>
      <div className="universe-caption">
        <strong>1click</strong>
        <span>One team. Shared context.</span>
      </div>
    </div>
  );
}




