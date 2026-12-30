// Call after both actors. Local origin at the victim's feet, positive X away from the caster.
function lastBell(ctx,fx,ghost){
 const {ring=0,light=1,soul=0}=fx,c=ctx
 c.save()
 if(soul&&ghost){
  c.save();c.translate(0,-soul*328);c.scale(-1+soul*.8,1-soul*.65)
  c.globalAlpha=.83*(1-soul);c.filter='grayscale(1) brightness(3)';c.globalCompositeOperation='lighter'
  if(ghost.atlas)MK.Sprites.blitImage(c,ghost,-192,-312);else c.drawImage(ghost,-192,-312);c.restore()
 }
 c.globalAlpha=light
 c.shadowColor='#a13aff';c.shadowBlur=15
 if(ring){
  c.save();c.strokeStyle='#ffecb8';c.lineWidth=4
  for(let i=0;i<4;i++){
   let t=ring-i*.1;if(t<0)continue
   c.globalAlpha=(1-t)*light
   c.beginPath();c.ellipse(0,-321+306*t,76+85*t,13+17*t,0,0,7);c.stroke()
  }
  c.restore()
 }
 c.translate(0,-425);c.rotate(Math.sin(ring*6.28)*.18)
 const g=c.createLinearGradient(-70,0,70,0)
 ;['#52234c','#c17739','#ffec91','#ad5434','#552041','#ffca62'].forEach((v,i)=>g.addColorStop(i/5,v))
 c.fillStyle=g;c.strokeStyle='#fff0c1';c.lineWidth=2
 function shape(d){let p=new Path2D(d);c.fill(p);c.stroke(p)}
 shape('M-8 9 Q-14 -14 0 -12 Q14 -14 8 9Z')
 shape('M-70 98 C-29 72 -67 9 0 6 C67 9 29 72 70 98 Q0 120 -70 98Z')
 c.shadowBlur=0;c.fillStyle='#341432';shape('M-68 99 Q0 84 68 99 Q0 117 -68 99Z')
 c.fillStyle=g;c.beginPath();c.arc(-16*Math.sin(6.28*ring),103,10,0,7);c.fill();c.stroke()
 c.stroke(new Path2D('M-40 33 Q0 25 40 33 M-47 72 Q0 65 47 72 M-52 80 Q0 73 52 80 M0 37V61 M-9 45H9'))
 c.restore()
}
