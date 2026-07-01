import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { MinistrySummary } from "@moc/shared";
import {
  cityPalette,
  resolveMood,
} from "../../shared/country-status.js";
import { buildCity, type CityScene } from "./build-city.js";
import "./voxel-city.css";

export interface VoxelCityProps {
  /** Нарративный статус страны — управляет палитрой и репликами. */
  countryStatus: string;
  ministries: MinistrySummary[];
  /** id своего министерства — тап по нему скроллит к карточке. */
  ownMinistryId?: string | null;
  /** Вызывается при тапе по своему зданию. */
  onFocusOwn?: () => void;
}

interface Picked {
  ministry: MinistrySummary;
}

function detectLowDetail(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  const narrow = window.innerWidth < 720;
  const fewCores = (navigator.hardwareConcurrency ?? 8) <= 4;
  return Boolean(coarse || narrow || fewCores);
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/** Внутренняя сцена: строит город, крутит камеру, тикает анимацию. */
function Scene({
  built,
  reducedMotion,
  activeRef,
  onPick,
}: {
  built: CityScene;
  reducedMotion: boolean;
  activeRef: React.MutableRefObject<boolean>;
  onPick: (id: string) => void;
}) {
  const { camera, size, gl } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);

  // подгонка ортографического зума под размер вьюпорта
  useEffect(() => {
    const cam = camera as THREE.OrthographicCamera;
    // Мельче масштаб — виден весь квартал, здания не вылезают за кадр.
    cam.zoom = Math.max(5, Math.min(14, Math.min(size.width, size.height) / 44));
    cam.updateProjectionMatrix();
  }, [camera, size.width, size.height]);

  // один статичный тик для prefers-reduced-motion
  useEffect(() => {
    if (reducedMotion) built.tick(0, 0);
  }, [reducedMotion, built]);

  useFrame((state, delta) => {
    if (reducedMotion || !activeRef.current) return;
    const now = state.clock.elapsedTime * 1000;
    built.tick(now, Math.min(0.05, delta));
  });

  // пикинг по тапу/клику
  useEffect(() => {
    const el = gl.domElement;
    const handler = (ev: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const meshes = built.pickables.map((p) => p.mesh);
      const hit = raycaster.intersectObjects(meshes, false)[0];
      if (hit) {
        const id = hit.object.userData.ministryId as string | undefined;
        if (id) onPick(id);
      }
    };
    el.addEventListener("pointerdown", handler);
    return () => el.removeEventListener("pointerdown", handler);
  }, [gl, camera, raycaster, built, onPick]);

  return (
    <>
      <primitive object={built.group} />
      <hemisphereLight args={[0xffe6c2, 0x202028, 0.9]} />
      <OrbitControls
        makeDefault
        enablePan={false}
        enableZoom={false}
        autoRotate={!reducedMotion}
        autoRotateSpeed={0.5}
        minPolarAngle={Math.PI / 5}
        maxPolarAngle={Math.PI / 2.6}
        target={[0, 3, 0]}
      />
    </>
  );
}

/** Воксельный 3D-город: 8 министерств-ориентиров, дороги, транспорт, жители. */
export default function VoxelCity({
  countryStatus,
  ministries,
  ownMinistryId,
  onFocusOwn,
}: VoxelCityProps) {
  const lowDetail = useMemo(detectLowDetail, []);
  const reducedMotion = useMemo(prefersReducedMotion, []);
  const mood = useMemo(() => resolveMood(countryStatus), [countryStatus]);
  const palette = useMemo(() => cityPalette(mood), [mood]);

  // Стабильная сигнатура города: меняется только когда меняется то, что реально
  // влияет на сцену (состав, репутация/проблемы → уровень огня, тип). Опрос отдаёт
  // новый массив ministries каждые 2с — но при том же контенте сигнатура та же,
  // поэтому buildCity НЕ пересобирается и вращение не дёргается.
  const cityKey = useMemo(
    () =>
      ministries
        .map((m) => `${m.id}:${m.reputation}:${m.problemsCount}:${m.isBot ? 1 : 0}`)
        .join("|"),
    [ministries],
  );

  const built = useMemo(
    () =>
      buildCity({
        ministries,
        mood,
        palette,
        perf: lowDetail ? 0.4 : 1,
        lowDetail,
        reducedMotion,
      }),
    // ministries намеренно вне зависимостей — его контент представлен cityKey;
    // иначе новый массив с тем же содержимым каждый опрос пересобирал бы город.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cityKey, mood, palette, lowDetail, reducedMotion],
  );

  useEffect(() => () => built.dispose(), [built]);

  // активность рендера: пауза при скрытой вкладке и вне вьюпорта
  const containerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(true);
  // последнее известное пересечение с вьюпортом — чтобы при возврате на вкладку
  // корректно восстановить рендер, не дожидаясь нового колбэка IntersectionObserver.
  const lastIntersectingRef = useRef(true);
  useEffect(() => {
    const onVis = () => {
      activeRef.current = !document.hidden && lastIntersectingRef.current;
    };
    document.addEventListener("visibilitychange", onVis);
    const el = containerRef.current;
    let io: IntersectionObserver | undefined;
    if (el && "IntersectionObserver" in window) {
      io = new IntersectionObserver(
        ([entry]) => {
          lastIntersectingRef.current = entry.isIntersecting;
          activeRef.current = entry.isIntersecting && !document.hidden;
        },
        { threshold: 0.05 },
      );
      io.observe(el);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      io?.disconnect();
    };
  }, []);

  const [picked, setPicked] = useState<Picked | null>(null);
  const byId = useMemo(() => new Map(ministries.map((m) => [m.id, m])), [ministries]);

  function handlePick(id: string) {
    if (id === ownMinistryId) {
      setPicked(null);
      onFocusOwn?.();
      return;
    }
    const m = byId.get(id);
    if (m) setPicked({ ministry: m });
  }

  return (
    <div
      ref={containerRef}
      className="voxel"
      style={{
        background: `radial-gradient(120% 90% at 78% 8%, ${palette.skyTop} 0%, ${palette.skyBottom} 72%)`,
      }}
    >
      <Canvas
        orthographic
        dpr={lowDetail ? 1 : [1, 2]}
        shadows={lowDetail ? false : "soft"}
        frameloop={reducedMotion ? "demand" : "always"}
        camera={{ position: [40, 30, 40], near: -120, far: 260, zoom: 9 }}
        gl={{ antialias: !lowDetail, alpha: true }}
        onCreated={({ scene, gl }) => {
          scene.fog = new THREE.Fog(palette.fog, 44, 130);
          gl.setClearColor(0x000000, 0);
        }}
      >
        <directionalLight
          position={[30, 44, 14]}
          intensity={palette.sunIntensity}
          color={palette.sun}
          castShadow={!lowDetail}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <directionalLight position={[-22, 20, -26]} intensity={0.5} color={0x5566aa} />
        <Scene
          built={built}
          reducedMotion={reducedMotion}
          activeRef={activeRef}
          onPick={handlePick}
        />
      </Canvas>

      {picked && (
        <div
          className="voxel__popover"
          role="dialog"
          aria-label={picked.ministry.name}
          onClick={() => setPicked(null)}
        >
          <div className="voxel__pop-card" onClick={(e) => e.stopPropagation()}>
            <div className="voxel__pop-name">{picked.ministry.name}</div>
            <div className="voxel__pop-row">
              репутация <b>{picked.ministry.reputation}</b> · влияние{" "}
              <b>{picked.ministry.influence}</b> · видимость{" "}
              <b>{picked.ministry.visibility}</b>
            </div>
            <div className="voxel__pop-row">
              проблем: <b>{picked.ministry.problemsCount}</b>
              {picked.ministry.isBot && <span className="voxel__pop-tag">бот</span>}
            </div>
            <button className="voxel__pop-close" onClick={() => setPicked(null)}>
              закрыть
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
