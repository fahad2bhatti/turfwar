# TURF WAR: Coach 98 — agent rules
Monorepo (npm workspaces): shared/ (pure sim, no DOM/Node), server/, client/.
## Pinned (Dec 2026) — do not upgrade
node >=22.12 · vite ^8.4.4 · typescript ~6.0.2 (NOT 7.x) · three 0.186.1 + @types/three 0.186.0
socket.io + socket.io-client 4.8.4 (NEVER install @types/socket.io-client) · vitest ^5.1.2 · root override ws >=8.23.0
## Forbidden
WebGPURenderer/TSL/ShaderMaterial/RawShaderMaterial/onBeforeCompile/EffectComposer · THREE.Clock (use THREE.Timer)
PCFSoftShadowMap (use PCFShadowMap) · innerHTML with user text (use textContent) · TODO/stub code
## Performance
setPixelRatio(min(dpr,2)) · mergeGeometries + vertex colors for characters · InstancedMesh with frustumCulled=false
no `new Vector3/Matrix4/Color` in per-frame loops · needsUpdate once per batch · dispose on teardown
## Commands
npm install · npm run typecheck && npm test && npm run build (run after EVERY phase)
## Security
No team codes/secrets in repo, README, prompts. Server URLs only via .env.example.
