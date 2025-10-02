import { OrbitControls, useAnimations, useGLTF, Stars } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useRef, useState } from "react";
import * as THREE from "three";

/**
 * CameraControls component to handle zoom and angle functionality
 */
function CameraControls({ zoomLevel, cameraAngle, onZoomChange, onCameraAngleChange }) {
  const { camera } = useThree();
  
  useEffect(() => {
    // Update camera position based on zoom level and angle
    const newPosition = [
      cameraAngle.x,
      cameraAngle.y,
      cameraAngle.z * zoomLevel
    ];
    camera.position.set(...newPosition);
    camera.lookAt(0, 0, 0); // Always look at the center
  }, [zoomLevel, cameraAngle, camera]);

  return null;
}

/**
 * CardAnimation component that loads and controls a GLTF animation.
 * It now finds a specific object ("hand") and applies a positional offset to it,
 * controls the speed of individual animation clips, and applies text to textures.
 */
function CardAnimation({ play, restart, speeds, cardImages }) {
  const group = useRef();
  // Load the GLB model and its animations
  const { scene, animations } = useGLTF("/cards/cardAnimation.glb");
  // useAnimations hook to get access to the animation actions
  const { actions, mixer } = useAnimations(animations, group);

  // This useEffect applies the image textures with text overlay to the card materials.
  useEffect(() => {
    if (!scene || !cardImages) return;

    const textureLoader = new THREE.TextureLoader();

    scene.traverse((object) => {
      // We are looking for the MESH that has the material.
      if (
        object.isMesh &&
        object.material &&
        object.material.name === "FrontMaterial"
      ) {
        // Now, check if its PARENT group is one of the cards we want to texture.
        const parent = object.parent;

        // --- NEW DEBUGGING LOG ---
        // This will print the name of every potential card object.
        // Check your browser console to see the exact names from your GLB file.
        if (parent) {
          console.log(
            `Found a mesh with 'FrontMaterial'. Its parent's name is: "${parent.name}"`
          );
        }
        // -------------------------

        if (parent && cardImages.hasOwnProperty(parent.name)) {
          // --- BUG FIX: Clone the material to ensure it's unique per card ---
          const material = object.material.clone();
          object.material = material; // Assign the unique material back to this mesh

          const imagePath = `/cards/${cardImages[parent.name]}`;

          console.log(`SUCCESS: Applying texture to parent "${parent.name}"`);

          textureLoader.load(imagePath, (texture) => {
            // --- Create a canvas to combine image and text ---
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");

            // Set canvas size to match the image
            canvas.width = texture.image.width;
            canvas.height = texture.image.height;

            // 1. Draw the card image
            ctx.drawImage(texture.image, 0, 0);

            // 2. Configure text style

            // Create a new texture from the canvas
            const canvasTexture = new THREE.CanvasTexture(canvas);
            canvasTexture.flipY = false;
            canvasTexture.colorSpace = THREE.SRGBColorSpace;

            // Apply the new combined texture
            material.map = canvasTexture;
            material.needsUpdate = true;
          });
        }
      }
    });
  }, [scene, cardImages]); // Depend on scene and cardImages.

  // This useEffect is dedicated to updating animation speeds.
  useEffect(() => {
    if (!actions || !Object.keys(actions).length) return;

    for (const action of Object.values(actions)) {
      const clipName = action.getClip().name.toLowerCase();
      let speedApplied = false;

      for (const [objectName, speed] of Object.entries(speeds)) {
        if (clipName.includes(objectName.toLowerCase())) {
          action.timeScale = speed;
          speedApplied = true;
          break;
        }
      }
      if (!speedApplied) {
        action.timeScale = 1;
      }
    }
  }, [speeds, actions]);

  // This useEffect handles finding the 'hand' object and applying the offset.
  useEffect(() => {
    if (!scene) return;
    const objectNameToMove = "hand";
    const offsetX = 10;
    scene.traverse((object) => {
      if (object.name === objectNameToMove) {
        // Ensure this logic runs only once
        if (object.parent && !object.parent.userData.isOffsetGroup) {
          console.log(`Found object: "${objectNameToMove}"`, object);

          const offsetGroup = new THREE.Group();
          offsetGroup.userData.isOffsetGroup = true;

          // Add the new group to the scene where the object was.
          if (object.parent) {
            object.parent.add(offsetGroup);
          }

          // Move the object into the new controlling group
          offsetGroup.add(object);

          // --- FIX ---
          // 1. Reset the object's LOCAL position relative to its new parent.
          // This is crucial for the animation to play correctly around the new center.
          object.position.set(0, 0, 0);

          // 2. Apply your desired position AND the offset to the PARENT GROUP.
          offsetGroup.position.set(-10.1, 1, 0.2);
          offsetGroup.position.x += offsetX;

          // 3. Initially hide the hand object
          object.visible = false;

          console.log(
            `Successfully re-parented and moved "${objectNameToMove}".`
          );
        }
      }
    });
  }, [scene]);

  // This useEffect handles showing/hiding the hand object based on play state
  useEffect(() => {
    if (!scene) return;
    scene.traverse((object) => {
      if (object.name === "hand") {
        object.visible = play;
      }
    });
  }, [scene, play]);

  // This useEffect handles the core animation controls: play, pause, and restart.
  useEffect(() => {
    if (!actions || !Object.keys(actions).length) {
      return;
    }

    if (restart) {
      Object.values(actions).forEach((action) => {
        action.reset().play();
      });
    } else {
      Object.values(actions).forEach((action) => {
        if (play) {
          if (!action.isRunning()) {
            action.play();
          }
          action.paused = false;
        } else {
          action.paused = true;
        }
      });
    }
  }, [play, restart, actions, animations]);

  // This useEffect runs once to configure all animations.
  useEffect(() => {
    if (!actions || !Object.keys(actions).length) return;

    Object.values(actions).forEach((action) => {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    });

    return () => {
      mixer.stopAllAction();
    };
  }, [actions, mixer]);

  return <primitive ref={group} object={scene} scale={1.5} />;
}

/**
 * Main App component to render the 3D scene and UI controls.
 */
export default function CardDistributionAnimation() {
  const [play, setPlay] = useState(false);
  const [restart, setRestart] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [cameraAngle, setCameraAngle] = useState({ x: 0, y: 4, z: 0 });

  // State to hold the speed multipliers for specific animations
  const [speeds, setSpeeds] = useState({
    hand: 1,
    "card.004": 0.8,
    "card.003": 0.8,
  });

  // State to hold the image paths for the card textures
  // Using the names you specified.
  const [cardImages, setCardImages] = useState({
    initial_card: "king.png",
    card003: "spades_as.png",
    card004: "heart_jh.png",
    card001: "king.png",
    card002: "king.png",
  });

  const handlePlay = () => {
    setRestart(false);
    setPlay(true);
  };

  const handlePause = () => {
    setPlay(false);
  };

  const handleRestart = () => {
    setRestart(true);
    setPlay(true);
    setTimeout(() => setRestart(false), 100);
  };

  // Handler to update the speed for a specific animation
  const handleSpeedChange = (objectName, speed) => {
    setSpeeds((prevSpeeds) => ({
      ...prevSpeeds,
      [objectName]: speed,
    }));
  };

  // Zoom control handlers
  const handleZoomIn = () => {
    setZoomLevel(prev => Math.min(prev + 0.2, 3.0));
  };

  const handleZoomOut = () => {
    setZoomLevel(prev => Math.max(prev - 0.2, 0.3));
  };

  const handleZoomReset = () => {
    setZoomLevel(1.0);
  };

  const handleZoomSliderChange = (event) => {
    setZoomLevel(parseFloat(event.target.value));
  };

  // Camera angle control handlers
  const handleCameraAngleChange = (axis, value) => {
    setCameraAngle(prev => ({
      ...prev,
      [axis]: parseFloat(value)
    }));
  };

  const handleCameraAngleReset = () => {
    setCameraAngle({ x: 0, y: 4, z: 0 });
  };

  const handlePresetAngle = (preset) => {
    switch(preset) {
      case 'front':
        setCameraAngle({ x: 0, y: 4, z: 0 });
        break;
      case 'side':
        setCameraAngle({ x: 15, y: 4, z: 0 });
        break;
      case 'top':
        setCameraAngle({ x: 0, y: 20, z: 0 });
        break;
      case 'back':
        setCameraAngle({ x: 0, y: 4, z: -15 });
        break;
      case 'diagonal':
        setCameraAngle({ x: 10, y: 10, z: 10 });
        break;
      default:
        break;
    }
  };

  return (
    <>
      <div
        style={{
          position: "absolute",
          top: 20,
          left: 20,
          zIndex: 1,
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        {/* --- Main Controls --- */}
        <div style={{ display: "flex", gap: "10px" }}>
          <button onClick={handlePlay}>▶ Play</button>
          <button onClick={handlePause}>⏸ Pause</button>
          <button onClick={handleRestart}>🔄 Restart</button>
        </div>

        {/* --- Camera Controls --- */}
        <div
          style={{
            background: "rgba(0,0,0,0.5)",
            padding: "10px",
            borderRadius: "8px",
            marginBottom: "10px",
          }}
        >
          <h4 style={{ margin: "0 0 10px 0", color: "white" }}>
            Camera Controls
          </h4>
          
          {/* Camera Position Display */}
          <div style={{ color: "white", marginBottom: "10px", fontSize: "12px" }}>
            <div><strong>Position:</strong> X: {cameraAngle.x.toFixed(1)}, Y: {cameraAngle.y.toFixed(1)}, Z: {cameraAngle.z.toFixed(1)}</div>
            <div><strong>Zoom Level:</strong> {zoomLevel.toFixed(1)}x</div>
          </div>

          {/* Preset Angle Buttons */}
          <div style={{ color: "white", marginBottom: "10px" }}>
            <div style={{ fontSize: "12px", marginBottom: "5px" }}>Preset Views:</div>
            <div style={{ display: "flex", gap: "3px", flexWrap: "wrap" }}>
              <button
                onClick={() => handlePresetAngle('front')}
                style={{ 
                  padding: "3px 6px",
                  backgroundColor: "#4CAF50",
                  color: "white",
                  border: "none",
                  borderRadius: "3px",
                  cursor: "pointer",
                  fontSize: "10px"
                }}
              >
                Front
              </button>
              <button
                onClick={() => handlePresetAngle('side')}
                style={{ 
                  padding: "3px 6px",
                  backgroundColor: "#4CAF50",
                  color: "white",
                  border: "none",
                  borderRadius: "3px",
                  cursor: "pointer",
                  fontSize: "10px"
                }}
              >
                Side
              </button>
              <button
                onClick={() => handlePresetAngle('top')}
                style={{ 
                  padding: "3px 6px",
                  backgroundColor: "#4CAF50",
                  color: "white",
                  border: "none",
                  borderRadius: "3px",
                  cursor: "pointer",
                  fontSize: "10px"
                }}
              >
                Top
              </button>
              <button
                onClick={() => handlePresetAngle('back')}
                style={{ 
                  padding: "3px 6px",
                  backgroundColor: "#4CAF50",
                  color: "white",
                  border: "none",
                  borderRadius: "3px",
                  cursor: "pointer",
                  fontSize: "10px"
                }}
              >
                Back
              </button>
              <button
                onClick={() => handlePresetAngle('diagonal')}
                style={{ 
                  padding: "3px 6px",
                  backgroundColor: "#4CAF50",
                  color: "white",
                  border: "none",
                  borderRadius: "3px",
                  cursor: "pointer",
                  fontSize: "10px"
                }}
              >
                Diagonal
              </button>
            </div>
          </div>

          {/* Camera Position Sliders */}
          <div style={{ color: "white", marginBottom: "10px" }}>
            <div style={{ fontSize: "12px", marginBottom: "5px" }}>Position Controls:</div>
            
            {/* X Position */}
            <div style={{ marginBottom: "5px" }}>
              <div style={{ fontSize: "10px", marginBottom: "2px" }}>X: {cameraAngle.x.toFixed(1)}</div>
              <input
                type="range"
                min="-30"
                max="30"
                step="0.5"
                value={cameraAngle.x}
                onChange={(e) => handleCameraAngleChange('x', e.target.value)}
                style={{ width: "100%", height: "4px" }}
              />
            </div>

            {/* Y Position */}
            <div style={{ marginBottom: "5px" }}>
              <div style={{ fontSize: "10px", marginBottom: "2px" }}>Y: {cameraAngle.y.toFixed(1)}</div>
              <input
                type="range"
                min="0"
                max="30"
                step="0.5"
                value={cameraAngle.y}
                onChange={(e) => handleCameraAngleChange('y', e.target.value)}
                style={{ width: "100%", height: "4px" }}
              />
            </div>

            {/* Z Position */}
            <div style={{ marginBottom: "5px" }}>
              <div style={{ fontSize: "10px", marginBottom: "2px" }}>Z: {cameraAngle.z.toFixed(1)}</div>
              <input
                type="range"
                min="-30"
                max="30"
                step="0.5"
                value={cameraAngle.z}
                onChange={(e) => handleCameraAngleChange('z', e.target.value)}
                style={{ width: "100%", height: "4px" }}
              />
            </div>
          </div>

          {/* Zoom Controls */}
          <div style={{ color: "white", marginBottom: "10px" }}>
            <div style={{ fontSize: "12px", marginBottom: "5px" }}>Zoom Level:</div>
            
            {/* Zoom Buttons */}
            <div style={{ display: "flex", gap: "3px", marginBottom: "5px" }}>
              <button
                onClick={handleZoomOut}
                disabled={zoomLevel <= 0.3}
                style={{ 
                  padding: "3px 6px",
                  backgroundColor: zoomLevel <= 0.3 ? "#666" : "#4CAF50",
                  color: "white",
                  border: "none",
                  borderRadius: "3px",
                  cursor: zoomLevel <= 0.3 ? "not-allowed" : "pointer",
                  fontSize: "10px"
                }}
              >
                🔍-
              </button>
              <button
                onClick={handleZoomReset}
                style={{ 
                  padding: "3px 6px",
                  backgroundColor: "#2196F3",
                  color: "white",
                  border: "none",
                  borderRadius: "3px",
                  cursor: "pointer",
                  fontSize: "10px"
                }}
              >
                🎯
              </button>
              <button
                onClick={handleZoomIn}
                disabled={zoomLevel >= 3.0}
                style={{ 
                  padding: "3px 6px",
                  backgroundColor: zoomLevel >= 3.0 ? "#666" : "#4CAF50",
                  color: "white",
                  border: "none",
                  borderRadius: "3px",
                  cursor: zoomLevel >= 3.0 ? "not-allowed" : "pointer",
                  fontSize: "10px"
                }}
              >
                🔍+
              </button>
            </div>

            {/* Zoom Slider */}
            <input
              type="range"
              min="0.3"
              max="3.0"
              step="0.1"
              value={zoomLevel}
              onChange={handleZoomSliderChange}
              style={{ width: "100%", height: "4px" }}
            />
            <div style={{ 
              display: "flex", 
              justifyContent: "space-between", 
              fontSize: "8px", 
              color: "#ccc",
              marginTop: "2px"
            }}>
              <span>0.3x</span>
              <span>3.0x</span>
            </div>
          </div>

          {/* Reset All Button */}
          <button
            onClick={() => {
              handleCameraAngleReset();
              handleZoomReset();
            }}
            style={{ 
              padding: "5px 10px",
              backgroundColor: "#FF9800",
              color: "white",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "11px",
              width: "100%"
            }}
          >
            🔄 Reset All
          </button>
        </div>

        {/* --- Individual Speed Controls --- */}
        <div
          style={{
            background: "rgba(0,0,0,0.5)",
            padding: "10px",
            borderRadius: "8px",
          }}
        >
          <h4 style={{ margin: "0 0 10px 0", color: "white" }}>
            Animation Speeds
          </h4>
          {Object.entries(speeds).map(([name, currentSpeed]) => (
            <div key={name} style={{ color: "white", marginBottom: "5px" }}>
              <span style={{ minWidth: "80px", display: "inline-block" }}>
                {name}:{" "}
              </span>
              <button
                onClick={() => handleSpeedChange(name, 0.5)}
                disabled={currentSpeed === 0.5}
                style={{ marginRight: "5px" }}
              >
                0.5x
              </button>
              <button
                onClick={() => handleSpeedChange(name, 1)}
                disabled={currentSpeed === 1}
                style={{ marginRight: "5px" }}
              >
                1x
              </button>
              <button
                onClick={() => handleSpeedChange(name, 2)}
                disabled={currentSpeed === 2}
              >
                2x
              </button>
            </div>
          ))}
        </div>
      </div>

      <Canvas
        camera={{ position: [0, 5, 15], fov: 45 }}
        style={{ width: "100vw", height: "100vh" }}
      >
        <color attach="background" args={["#0b0f19"]} />
        <ambientLight intensity={1} />
        <directionalLight position={[5, 5, 5]} intensity={2.5} castShadow />
        <Stars radius={80} depth={50} count={8000} factor={4} saturation={0} fade />
        <Suspense fallback={null}>
          <CameraControls 
            zoomLevel={zoomLevel} 
            cameraAngle={cameraAngle}
            onZoomChange={setZoomLevel} 
            onCameraAngleChange={setCameraAngle}
          />
          <CardAnimation
            play={play}
            restart={restart}
            speeds={speeds}
            cardImages={cardImages}
          />
        </Suspense>
        <OrbitControls />
      </Canvas>
    </>
  );
}
