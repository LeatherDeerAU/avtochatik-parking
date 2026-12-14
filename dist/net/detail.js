// Both meshes follow the same suspension, steering and wheel phases.
// Use hysteresis so camera movement near a threshold doesn't flicker.
export function detailLevel(car,distance,near,active){
  const low=car.lowDetail;
  if(!low)return;
  const far=!near&&distance>(active?(low.visible?44:54):(low.visible?19:24));
  low.visible=far;
  for(const part of car.modelParts)part.visible=!far;
  if(!far)return;
  car.lowBody.quaternion.copy(car.modelParts[0].quaternion);
  for(let i=0;i<car.wheels.length;i++){
    const from=car.wheels[i],to=car.lowWheels[i];
    to.pivot.rotation.y=from.pivot.rotation.y;
    to.spin.rotation.x=from.spin.rotation.x;
  }
}
