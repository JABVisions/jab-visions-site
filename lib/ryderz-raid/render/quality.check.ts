import assert from 'node:assert/strict';
import * as THREE from 'three';
import { instanceCopies, untrackInstances } from './instancing';
import { adoptImportedMesh } from './surfaces';
import { allowPropShadows, readRenderBudget, releasePropShadows, renderBudget } from './quality';

const desktop = renderBudget({ coarse: false, hoverNone: false, width: 1440, memory: 8 });
assert.equal(desktop.tight, false);
assert.equal(desktop.pixelRatioCap, 1.5);
assert.equal(desktop.shadowMapSize, 2048);
assert.equal(desktop.shadowType, THREE.PCFSoftShadowMap);
assert.equal(desktop.msaa, true);
assert.equal(desktop.halfFloat, true);
assert.equal(desktop.bloom, true);
assert.equal(desktop.pointLights, 6);
assert.equal(desktop.maxAlive, 32);
assert.equal(desktop.rain, 5200);
assert.equal(desktop.cameraFarCap, null);
assert.equal(desktop.powerPreference, 'high-performance');
assert.equal(desktop.eagerScale, false);

const phone = renderBudget({ coarse: true, hoverNone: true, width: 390 });
assert.equal(phone.tight, true);
assert.equal(phone.pixelRatioCap, 1);
assert.equal(phone.shadowMapSize, 512);
assert.equal(phone.shadowType, THREE.PCFShadowMap);
assert.equal(phone.msaa, false);
assert.equal(phone.halfFloat, false);
assert.equal(phone.bloom, false);
assert.equal(phone.pointLights, 2);
assert.equal(phone.maxAlive, 14);
assert.ok(phone.rain < 1200);
assert.equal(phone.cameraFarCap, 720);
assert.equal(phone.powerPreference, 'default');
assert.equal(phone.eagerScale, true);

assert.equal(renderBudget({ coarse: false, hoverNone: false, width: 800, memory: 16 }).tight, true);
assert.equal(renderBudget({ coarse: false, hoverNone: true, width: 800, memory: 8 }).tight, true);
assert.equal(renderBudget({ coarse: false, hoverNone: true, width: 1440, memory: 8 }).tight, false);
assert.equal(renderBudget({ coarse: false, hoverNone: false, width: 1440, memory: 8 }).tight, false);
assert.equal(renderBudget({ coarse: false, hoverNone: false, width: 1280, memory: 4 }).tight, true);
assert.equal(readRenderBudget().tight, false);

// A model that finishes loading after the first shadow sweep must stay out of the shadow pass.
const parent = new THREE.Group();
const geometry = new THREE.BoxGeometry(1, 2, 1);
const material = new THREE.MeshStandardMaterial();
const left = new THREE.Mesh(geometry, material);
const right = new THREE.Mesh(geometry, material);
const leftRoot = new THREE.Group();
const rightRoot = new THREE.Group();
leftRoot.add(left);
rightRoot.add(right);
rightRoot.position.x = 4;
parent.add(leftRoot, rightRoot);
releasePropShadows(parent);
assert.equal(left.castShadow, false);

allowPropShadows(false);
adoptImportedMesh(left);
adoptImportedMesh(right);
assert.equal(left.castShadow, false, 'a late GLB stays out of the shadow pass');
assert.equal(left.receiveShadow, true);
const batched = instanceCopies(parent, [leftRoot, rightRoot], 'late-buildings');
assert.equal(batched.instanced.length, 1);
assert.equal(batched.instanced[0].castShadow, false, 'the instanced copy stays out of the shadow pass');

allowPropShadows(true);
adoptImportedMesh(left);
assert.equal(left.castShadow, true);
untrackInstances();
geometry.dispose();
material.dispose();
