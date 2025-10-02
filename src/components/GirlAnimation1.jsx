import { OrbitControls, useAnimations, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";

// --- ANIMATION CONFIGURATION ---
const ANIMATION_PARTS = [
  // Note: Using your latest camera/speed values from the prompt
  {
    id: 0,
    start: 2400,
    end: 3000,
    repeats: 1,
    speed: 0.1,
    cameraPosition: [0, 0, 8],
    cameraFOV: 40,
  },

  {
    id: 1,
    start: 4000,
    end: 4350,
    repeats: 10,
    speed: 0.5,
    cameraPosition: [0, 0, 8],
    cameraFOV: 40,
  },

  {
    id: 2,
    start: 500,
    end: 3000,
    repeats: 1,
    speed: 0.1,
    cameraPosition: [0, 2, 0],
    cameraFOV: 50,
  },
  {
    id: 3,
    start: 4350,
    end: 4351,
    repeats: 5,
    speed: 0.1,
    cameraPosition: [0, 0, 8],
    cameraFOV: 20,
  },

  {
    id: 4,
    start: 4351,
    end: Infinity,
    repeats: 1,
    speed: 0.1,
    cameraPosition: [0, 2, 0],
    cameraFOV: 50,
  },
];

const END_HOLD_TIME_MS = 4300;

// State machine for the custom animation logic
const ANIMATION_STATE = {
  INITIAL: "initial",
  PLAYING: "playing",
};

// ----------------------------------------------------------------------
// --- Model Component: Handles All Control Logic (Animation & Camera) ---
// ----------------------------------------------------------------------
function Model({
  modelPath,
  onReady,
  onCameraUpdate,
  isUserControllingCamera,
}) {
  const group = useRef();
  const { scene, animations } = useGLTF(modelPath);
  const { actions, mixer } = useAnimations(animations, group);

  const { camera } = useThree();

  const allActions = Object.values(actions).filter((action) => action);
  const masterAction = allActions[0];

  const [sequenceState, setSequenceState] = useState(ANIMATION_STATE.INITIAL);
  const [currentPartIndex, setCurrentPartIndex] = useState(0);
  const [currentPartRepeats, setCurrentPartRepeats] = useState(0);

  // 1. Setup Effect: Initialization and Initial Camera Placement
  useEffect(() => {
    if (allActions.length === 0 || !masterAction) {
      onReady && onReady();
      return;
    }

    const initialCam = ANIMATION_PARTS[0];
    camera.position.set(...initialCam.cameraPosition);
    camera.fov = initialCam.cameraFOV;
    camera.updateProjectionMatrix();

    allActions.forEach((action) => {
      action.reset().play();
      action.time = END_HOLD_TIME_MS / 1000;
      // ✨ CHANGED: We no longer need to manually pause actions.
      // The play/pause state will be controlled globally by mixer.timeScale.
      action.loop = THREE.LoopOnce;
      action.clampWhenFinished = true;
    });

    window.gltfAnimationControls = {
      startPlay: () => {
        allActions.forEach((action) => {
          action.time = ANIMATION_PARTS[0].start / 1000;
          // ✨ CHANGED: No need to set action.paused = false
        });
        setCurrentPartIndex(0);
        setCurrentPartRepeats(0);
        setSequenceState(ANIMATION_STATE.PLAYING);
      },
    };

    onReady && onReady();

    // Initial update for display
    onCameraUpdate({
      target: {
        index: 0,
        position: ANIMATION_PARTS[0].cameraPosition,
        fov: ANIMATION_PARTS[0].cameraFOV,
      },
      actual: {
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z,
        fov: camera.fov,
      },
    });

    return () => {
      if (window.gltfAnimationControls) {
        delete window.gltfAnimationControls;
      }
      allActions.forEach((action) => action.stop());
    };
  }, [allActions.length, onReady, masterAction, camera, onCameraUpdate]);

  // 2. Main Animation Loop (useFrame)
  useFrame((state, delta) => {
    if (allActions.length === 0 || !mixer || !masterAction) return;

    const currentPart = ANIMATION_PARTS[currentPartIndex];
    const isLastPartInConfig = currentPartIndex === ANIMATION_PARTS.length - 1;

    // --- CAMERA CONTROL & DISPLAY UPDATE ---

    // Only run programmatic control if the user is NOT controlling the camera
    if (!isUserControllingCamera) {
      const targetPosition = new THREE.Vector3(...currentPart.cameraPosition);
      const interpolationFactor = 0.05;

      // Smoothly move camera position and FOV
      camera.position.lerp(targetPosition, interpolationFactor);
      camera.fov += (currentPart.cameraFOV - camera.fov) * interpolationFactor;
      camera.updateProjectionMatrix();
    }

    // Call callback to update parent state for display (always send actual camera state)
    if (onCameraUpdate) {
      onCameraUpdate({
        target: {
          index: currentPartIndex,
          position: currentPart.cameraPosition,
          fov: currentPart.cameraFOV,
        },
        actual: {
          x: camera.position.x,
          y: camera.position.y,
          z: camera.position.z,
          fov: camera.fov,
        },
      });
    }

    // ✨ --- REFACTORED ANIMATION CONTROL --- ✨
    // We now control speed and play/pause state using the mixer's timeScale property.
    // This is a more robust and conventional method in three.js for handling speed.
    if (sequenceState === ANIMATION_STATE.PLAYING) {
      mixer.timeScale = currentPart.speed;
    } else {
      // When not playing, setting timeScale to 0 effectively pauses the animation.
      mixer.timeScale = 0;
    }
    // Always update the mixer. The delta time will be internally scaled by timeScale.
    mixer.update(delta);

    // --- ANIMATION SEQUENCE LOGIC ---
    // Only check for segment transitions if the animation is supposed to be playing.
    if (sequenceState === ANIMATION_STATE.PLAYING) {
      const currentTimeMs = masterAction.time * 1000;
      const clipDurationMs = masterAction._clip.duration * 1000;

      const segmentEndMs =
        isLastPartInConfig && currentPart.end === Infinity
          ? clipDurationMs
          : currentPart.end;

      if (currentTimeMs >= segmentEndMs) {
        // A. Handle Repeats
        if (currentPartRepeats < currentPart.repeats - 1) {
          setCurrentPartRepeats((prev) => prev + 1);
          allActions.forEach((action) => {
            action.time = currentPart.start / 1000;
          });
        } else if (currentPartIndex < ANIMATION_PARTS.length - 1) {
          // B. Move to the Next Segment
          const nextPartIndex = currentPartIndex + 1;

          setCurrentPartIndex(nextPartIndex);
          setCurrentPartRepeats(0);

          // Jump ALL actions to the next segment's start time
          allActions.forEach((action) => {
            action.time = ANIMATION_PARTS[nextPartIndex].start / 1000;
          });
        } else {
          // C. Sequence Complete: Transition to INITIAL/Hold state
          setSequenceState(ANIMATION_STATE.INITIAL);

          // Set all actions to the final hold time (1000ms) and pause
          allActions.forEach((action) => {
            action.time = END_HOLD_TIME_MS / 1000;
          });
        }
      }
    }
  });

  return <primitive object={scene} ref={group} dispose={null} />;
}

// ----------------------------------------------------------------------
// --- Main Viewer Component: Handles Canvas, UI, and Display State ---
// ----------------------------------------------------------------------
export default function ModelViewer() {
  const GLB_PATH = "girl animation1.glb";

  const [isReady, setIsReady] = useState(false);
  const [isUserControllingCamera, setIsUserControllingCamera] = useState(false);

  const [cameraDisplay, setCameraDisplay] = useState({
    target: {
      index: 0,
      position: ANIMATION_PARTS[0].cameraPosition,
      fov: ANIMATION_PARTS[0].cameraFOV,
    },
    actual: { x: 0, y: 0, z: 0, fov: 0 },
  });

  const handleModelReady = useCallback(() => {
    setIsReady(true);
  }, []);

  const handlePlayButtonClick = useCallback(() => {
    if (window.gltfAnimationControls?.startPlay) {
      window.gltfAnimationControls.startPlay();
    } else {
      console.error(
        "Animation controls not yet initialized or model failed to load."
      );
    }
  }, []);

  const handleCameraUpdate = useCallback((data) => {
    setCameraDisplay(data);
  }, []);

  // Format target camera info for display
  const targetPosString = cameraDisplay.target.position
    .map((p) => p.toFixed(2))
    .join(", ");
  const targetFovString = cameraDisplay.target.fov.toFixed(2);

  // Format actual camera info for display
  const actualPosString = `${cameraDisplay.actual.x.toFixed(
    2
  )}, ${cameraDisplay.actual.y.toFixed(2)}, ${cameraDisplay.actual.z.toFixed(
    2
  )}`;
  const actualFovString = cameraDisplay.actual.fov.toFixed(2);

  return (
    // 💥 Layout container using flexbox for side-by-side layout
    <div
      style={{
        display: "flex",
        height: "100vh",
        width: "100vw",
        backgroundColor: "#f0f0f0",
      }}
    >
      {/* 💥 LEFT CONTROL PANEL */}
      <div
        style={{
          width: "300px", // Fixed width for the control panel
          padding: "15px",
          backgroundColor: "#282c34",
          color: "white",
          overflowY: "auto",
          flexShrink: 0, // Prevent shrinking
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          fontFamily: "sans-serif",
          textAlign: "center",
        }}
      >
        <h3 style={{ margin: "0 0 15px 0", color: "#61dafb" }}>
          Animation Controls
        </h3>

        {/* CAMERA DISPLAY */}
        <div
          style={{
            marginBottom: "15px",
            border: "1px solid #555",
            padding: "10px",
            borderRadius: "5px",
            backgroundColor: "#444",
            width: "100%",
            boxSizing: "border-box",
          }}
        >
          <h4 style={{ margin: "0 0 5px 0", color: "#8FBC8F" }}>
            Target (Part {cameraDisplay.target.index})
          </h4>
          <p style={{ margin: "0", fontSize: "12px", wordBreak: "break-all" }}>
            Pos: [{targetPosString}]<br />
            FOV: {targetFovString}
          </p>
          <h4 style={{ margin: "10px 0 5px 0", color: "#FFD700" }}>
            Actual Camera (Copy!)
          </h4>
          <p
            style={{
              margin: "0",
              fontSize: "14px",
              wordBreak: "break-all",
              fontWeight: "bold",
            }}
          >
            Pos: [{actualPosString}]
          </p>
          <p
            style={{
              margin: "5px 0 0 0",
              fontSize: "14px",
              fontWeight: "bold",
            }}
          >
            FOV: {actualFovString}
          </p>
        </div>

        {/* PLAY BUTTON */}
        <button
          onClick={handlePlayButtonClick}
          disabled={!isReady}
          style={{
            padding: "10px 20px",
            fontSize: "16px",
            border: "none",
            borderRadius: "5px",
            cursor: isReady ? "pointer" : "not-allowed",
            backgroundColor: isReady ? "#4CAF50" : "#888",
            color: "white",
            transition: "background-color 0.3s",
            width: "90%",
          }}
        >
          {isReady ? "▶️ Run Sequence" : "Loading..."}
        </button>

        <p
          style={{
            marginTop: "20px",
            fontSize: "11px",
            textAlign: "left",
            width: "100%",
            borderTop: "1px solid #444",
            paddingTop: "10px",
          }}
        >
          <strong>Tip:</strong> Drag the model to temporarily take manual
          control of the camera. The <strong>Actual Camera State</strong>{" "}
          display shows the new values to use in <code>ANIMATION_PARTS</code>.
        </p>
      </div>

      {/* 💥 CANVAS CONTAINER (Takes up remaining space) */}
      <div style={{ flexGrow: 1, height: "100vh" }}>
        <Canvas>
          <ambientLight intensity={0.8} />
          <directionalLight position={[10, 10, 5]} intensity={1.5} />
          <directionalLight position={[-10, -10, -5]} intensity={0.5} />

          <Model
            modelPath={GLB_PATH}
            onReady={handleModelReady}
            onCameraUpdate={handleCameraUpdate}
            isUserControllingCamera={isUserControllingCamera}
          />

          <OrbitControls
            onStart={() => setIsUserControllingCamera(true)}
            onEnd={() => setIsUserControllingCamera(false)}
          />
        </Canvas>
      </div>
    </div>
  );
}
