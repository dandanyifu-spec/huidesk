// Chords, envelope and four-second spacing from the supplied Desk v1.6 demo.
const chords=[[146.83,220,369.99],[110,220,329.63],[130.81,196,293.66],[98,246.94,392]];
let context,loop,version=0;
export const playing=()=>!!loop && context?.state==='running';
export async function stopSound() {
  version++;clearInterval(loop);loop=null;
  const old=context;context=null;
  if(old && old.state!=='closed') await old.close().catch(()=>{});
}
export async function playSound() {
  if(playing())return true;
  const token=++version;
  try {
    context??=new (window.AudioContext||window.webkitAudioContext)();
    const current=context;
    await Promise.race([current.resume(),new Promise((_,reject)=>setTimeout(()=>reject(Error()),1500))]);
    if(token!==version || current.state!=='running')return false;
    let index=0;
    function chord() {
      const t=current.currentTime;
      for(const f of chords[index++%chords.length]) {
        const oscillator=current.createOscillator(),gain=current.createGain();
        oscillator.frequency.value=f;
        gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.045,t+1.6);
        gain.gain.linearRampToValueAtTime(0,t+6);
        oscillator.connect(gain).connect(current.destination);oscillator.start(t);oscillator.stop(t+6);
      }
    }
    chord();clearInterval(loop);loop=setInterval(chord,4000);return true;
  } catch {if(token===version)await stopSound();return false;}
}
