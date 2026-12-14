import { loadFleetCar } from './fleet-cars.js?v=20261214f';

export async function loadPassat() {
  const car = await loadFleetCar('passat-gt');
  car.group.name = 'Volkswagen Passat CC facelift 2012';
  return car;
}
