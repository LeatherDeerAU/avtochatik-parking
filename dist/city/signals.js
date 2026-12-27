// Seconds of simulation, in two perpendicular phases. There is a short
// all-red interval. The cycle is for the game, not a local signal timetable.
export function colourAt(axis,time){
  const t=(time+axis*16)%32;
  return t<13?2:t<15?1:0;
}
