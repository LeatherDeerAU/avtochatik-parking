import * as THREE from 'three';
import { createTriumphModel } from './triumph-model.js?v=20261116-rounded';

export async function loadTriumph() {
  return createTriumphModel(THREE);
}
