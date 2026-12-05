// Original movement recipes for the arm, abdominal and grip exercise catalog.
// Distances are metres in the approved rig (Y up, +Z forward). Each numbered
// entry is a catalog ordinal, not a shared asset URL; its motion and apparatus
// are instantiated independently.
export function createArmsCore(ctx) {
  const {
    T, V, Q, axisX, axisY, holder, equipment, bones, rest, reset, update,
    worldP, worldQ, setWorldP, setWorldQ, baseQ, orient, tiltPelvis, legs, arm,
    armTo, handPose, grip, mat, box, rod, dumbbell, dark, rubber, steel, teal, pad,
  } = ctx
  const result = {}
  const sides = [['l', 1], ['r', -1]]
  const tau = 2 * Math.PI
  const wave = t => (1 - Math.cos(tau * t)) / 2
  const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
  const axisZ = V(0, 0, 1)
  const bandMat = mat('#db8e45', .78)
  const cableMat = mat('#333c3e', .8)
  const carpet = mat('#94aaa4', .94)
  const plateMat = rubber
  function camera(target = V(0, .85, .06), half = 1.02, from = V(3.5, 1.55, 3.4)) {
    return { target, half, from }
  }
  function register(id, setup, draw, seconds = 4) {
    result[id] = { setup, draw, seconds }
  }
  function supportMat(y = .015) {
    box(equipment, [.72, .022, 2.20], [0, y, -.86], carpet)
  }
  function basicSeat(y = .44, z = 0, width = .42) {
    box(equipment, [width, .075, .38], [0, y - .0375, z], pad)
    box(equipment, [.08, y - .07, .08], [0, (y - .07) / 2, z], steel)
    box(equipment, [.56, .045, .14], [0, .023, z], dark)
  }
  function seatBack(y = .44, z = 0, backAngle = 0, long = .7) {
    basicSeat(y, z)
    const back = box(equipment, [.32, long, .06], [0, y + Math.cos(backAngle) * long / 2, z - .2 + Math.sin(backAngle) * long / 2], pad)
    back.rotation.x = backAngle
    rod(equipment, V(0, .075, z - .12), V(0, y + long * .65, z - .2 + Math.sin(backAngle) * long * .65), .032, steel)
  }
  function preacher(machine = false) {
    basicSeat(.44, -.05)
    const cushion = box(equipment, [.48, .055, machine ? .23 : .49], [0, machine ? .765 : .716, machine ? .115 : .22], pad)
    cushion.rotation.x = .68
    rod(equipment, V(0, .06, .37), V(0, .66, .22), .055, steel)
    box(equipment, [.66, .045, .14], [0, .023, .37], dark)
    if (machine) {
      box(equipment, [.3, .85, .3], [.64, .48, .42], dark)
      for (let i = 0; i < 6; i++) box(equipment, [.25, .035, .24], [.64, .13 + i * .046, .42], steel)
      rod(equipment, V(.64, .82, .42), V(.64, .82, .22), .04, steel)
    }
  }
  function flatBench() {
    box(equipment, [.34, .085, 1.1], [0, .4475, -1.17], pad)
    for (const z of [-1.55, -.72]) {
      box(equipment, [.08, .39, .1], [0, .245, z], steel)
      box(equipment, [.64, .07, .12], [0, .035, z], dark)
    }
    box(equipment, [.08, .08, .83], [0, .22, -1.135], steel)
  }
  function barbell(gripWidth = .44, ez = false) {
    const g = new T.Group()
    const half = Math.max(.63, gripWidth/2+.2)
    if (ez) {
      const p = [V(-half,0,0), V(-gripWidth*.7,0,0), V(-gripWidth*.45,0,.055),
        V(-.08,0,-.035), V(.08,0,-.035), V(gripWidth*.45,0,.055),
        V(gripWidth*.7,0,0), V(half,0,0)]
      for (let i=0;i<p.length-1;i++) rod(g,p[i],p[i+1],.017,steel)
    } else rod(g,V(-half,0,0),V(half,0,0),.017,steel)
    for (const s of [-1,1]) {
      rod(g,V(s*(half-.12),0,0),V(s*(half-.055),0,0),.135,plateMat,32)
      rod(g,V(s*(half-.054),0,0),V(s*(half-.025),0,0),.098,teal,24)
      rod(g,V(s*(half-.022),0,0),V(s*half,0,0),.023,steel)
    }
    equipment.add(g)
    return g
  }
  function kettlebell(wide = false) {
    // Origin is the centre of the handle, the weight is hanging beneath it.
    const g = new T.Group()
    const body = new T.Mesh(new T.SphereGeometry(.092, 20, 14), dark)
    body.position.set(0, -.158, 0)
    body.scale.y = .92
    body.castShadow = true
    body.receiveShadow = true
    g.add(body)
    const gripHalf = wide ? .105 : .054
    rod(g,V(-gripHalf,0,0),V(gripHalf,0,0),.017,steel)
    rod(g,V(-gripHalf,0,0),V(-.066,-.095,0),.014,dark)
    rod(g,V(gripHalf,0,0),V(.066,-.095,0),.014,dark)
    equipment.add(g)
    return g
  }
  function dynamicLine(material = cableMat, radius = .008) {
    const m = rod(equipment,V(0,0,0),V(0,1,0),radius,material,10)
    return (a,b) => {
      const delta = b.clone().sub(a)
      m.position.copy(a).add(b).multiplyScalar(.5)
      m.scale.y = Math.max(.001,delta.length())
      m.quaternion.setFromUnitVectors(axisY,delta.normalize())
    }
  }
  function cableTower(x, z, h = 1.96) {
    box(equipment, [.34,.09,.42], [x,.045,z], dark)
    for (const dx of [-.13,.13]) rod(equipment,V(x+dx,.08,z),V(x+dx,h,z),.026,steel)
    box(equipment,[.34,.08,.26],[x,h,z],dark)
    for (let i=0;i<8;i++) box(equipment,[.23,.04,.22],[x,.16+i*.048,z],rubber)
    rod(equipment,V(x,.14,z),V(x,h,z),.013,steel)
  }
  function bandAnchor(anchor) {
    if (anchor.y > .35) {
      rod(equipment,V(anchor.x,.05,anchor.z),V(anchor.x,anchor.y+.17,anchor.z),.026,steel)
      box(equipment,[.33,.045,.27],[anchor.x,.024,anchor.z],dark)
    } else box(equipment,[.46,.026,.15],[anchor.x,.013,anchor.z],rubber)
  }
  function handle() {
    const g = new T.Group()
    rod(g,V(-.06,0,0),V(.06,0,0),.017,rubber)
    equipment.add(g)
    return g
  }
  function ropeHandle() {
    const g=handle()
    rod(g,V(-.06,0,0),V(-.06,0,.035),.02,steel)
    rod(g,V(.06,0,0),V(.06,0,.035),.02,steel)
    return g
  }
  function palm(side, direction, twist = 0, close = .82) {
    // Robust palm frame even when the fingers point across the body.
    const y = direction.clone().normalize()
    const lateral = Math.abs(y.x) > .97 ? V(0,0,1) : V(1,0,0)
    const x = lateral.addScaledVector(y,-lateral.dot(y)).normalize()
    const z = x.clone().cross(y)
    const q = Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z))
    q.multiply(Q().setFromAxisAngle(axisY,twist))
    setWorldQ('hand_'+side,q)
    if (close) grip(side, close)
  }
  function center(side) {
    return bones.get('hand_'+side).localToWorld(V(0,.106,.026))
  }
  function setSingle(prop, side, bell = false, offset = 0) {
    prop.position.copy(center(side))
    prop.quaternion.copy(worldQ('hand_'+side))
    if (offset) prop.position.add(V(offset,0,0).applyQuaternion(prop.quaternion))
    if (bell) {
      // The bell's body follows gravity while its handle follows the grip.
      const gripAxis = V(1,0,0).applyQuaternion(prop.quaternion)
      gripAxis.y = 0
      if (gripAxis.lengthSq() > .01) prop.quaternion.setFromUnitVectors(V(1,0,0),gripAxis.normalize())
    }
  }
  function setBar(prop) {
    const l=center('l'),r=center('r'),delta=l.clone().sub(r).normalize()
    prop.position.copy(l).add(r).multiplyScalar(.5)
    prop.quaternion.setFromUnitVectors(V(1,0,0),delta)
  }
  function neutralArm(side,s,direction=V(s*.055,-1,.03)) {
    arm(side,direction,V(s*.015,-1,.04))
    palm(side,V(s*.015,-1,.04),s*Math.PI/2,.18)
  }
  function standing(pitch=0, lowered=0, z=0, stagger=0) {
    reset()
    tiltPelvis(pitch,V(0,.891-lowered,z))
    for (const [side,s] of sides)
      legs(side,V(s*.18,.069,rest.get('foot_'+side).worldP.z+s*stagger),V(s*.15,0,1))
  }
  function seated(pitch=0,z=-.045,height=.535,spread=.21,footZ=.43) {
    reset(pitch)
    setWorldP('pelvis',V(0,height,z))
    for(const [side,s] of sides) legs(side,V(s*spread,.069,footZ),V(s*.15,1,.85))
  }
  // Arm resistance follows the actual grip centres, not independently animated
  // weight positions. The cable and band lines are rebuilt only in transform.
  function resistance(config) {
    const props=[]
    const links=[]
    let bar
    const active=config.one?['l']:['l','r']
    if (['barbell','ez','smith'].includes(config.kind)) bar=barbell(config.width,config.kind==='ez')
    else if (['dumbbell','kettlebell'].includes(config.kind)) {
      for(const side of active) props.push([side,config.kind==='kettlebell'?kettlebell():dumbbell()])
    } else if (['cable','band','machine'].includes(config.kind)) {
      const anchors=config.anchors||[V(0,.16,.82)]
      if(config.kind==='cable'){
        for(const a of anchors) cableTower(a.x,a.z)
      } else if(config.kind==='band') {
        for(const a of anchors) bandAnchor(a)
      }
      if(config.bar) {
        bar = new T.Group()
        rod(bar,V(-.24,0,0),V(.24,0,0),.017,steel)
        equipment.add(bar)
      } else {
        for(const side of active) props.push([side,config.rope?ropeHandle():handle()])
      }
      for(let i=0;i<(config.bar?1:active.length);i++)
        links.push(dynamicLine(config.kind==='machine'?steel:config.kind==='band'?bandMat:cableMat,config.kind==='machine'?.023:config.kind==='band'?.012:.007))
      return ()=>{
        for(const [side,p] of props) setSingle(p,side)
        if(bar)setBar(bar)
        for(let i=0;i<links.length;i++){
          const side=active[i]
          const endpoint=bar?(config.kind==='machine'?bar.localToWorld(V(.24,0,0)):bar.position):center(side)
          links[i](anchors[Math.min(i,anchors.length-1)],endpoint)
        }
      }
    }
    return ()=>{
      if(bar)setBar(bar)
      for(const [side,p] of props)setSingle(p,side,config.kind==='kettlebell',config.rotation?.07:0)
    }
  }
  // Biceps: upper arm held still; flexion takes place about elbow. Each variant
  // selects its own arm position, grip, support and resistance geometry.
  function curl(id, config) {
    let load
    register(id,()=>{
      if(config.pose==='preacher')preacher(config.kind==='machine')
      if(config.pose==='incline')seatBack(.44,.0,-.52)
      if(config.pose==='spider') {
        basicSeat(.44,-.25)
        const cushion=box(equipment,[.30,.29,.07],[0,.694,.065],pad)
        cushion.rotation.x=.53
        rod(equipment,V(0,.05,.24),V(0,.68,.065),.045,steel)
      }
      if(config.pose==='concentration') basicSeat(.44,0,.45)
      load=resistance(config)
      return camera(V(0,config.pose?.includes('incline')?.81:.84,.1),config.pose?1.02:1.05)
    },t=>{
      if(config.pose==='preacher') seated(.09,-.05,.535,.22,.45)
      else if(config.pose==='incline') seated(-.52,-.035,.535,.21,.43)
      else if(config.pose==='spider') seated(.53,-.18,.57,.23,.43)
      else if(config.pose==='concentration') seated(.82,0,.53,.32,.51)
      else standing(config.pose==='behind'?-.025:.02,0,0,config.pose==='behind'?.1:0)
      for(const [side,s] of sides){
        if(config.one&&side==='r'){
          if(config.pose==='concentration') {armTo(side,V(-.29,.59,.39),V(-.2,-.4,.1),V(0,0,1));palm(side,V(0,0,1),0,.06)}
          else neutralArm(side,s);continue
        }
        const fraction=wave(t)
        // Alternate one arm at a time, with a complete smooth out/back cycle.
        const p=config.alternate?(side==='l'?(t<.5?wave(t*2):0):(t>=.5?wave((t-.5)*2):0)):fraction
        let upperAngle=config.pose==='preacher'? .92:config.pose==='concentration'?.37:config.pose==='incline'?-.13:config.pose==='spider'?-.03:config.pose==='behind'?-.05:.11
        if(config.drag)upperAngle=.16-.50*p
        const shoulderSpread=config.pose==='concentration'?.23:['dumbbell','kettlebell'].includes(config.kind)?.16:.045
        const upper=config.high?V(s*.92,0,.06):V(s*shoulderSpread,-Math.cos(upperAngle),Math.sin(upperAngle))
        const bend=config.high? p*2.17:.20+(config.pose==='preacher'?1.57:1.99)*p
        let lower
        if(config.high)lower=V(s*Math.cos(bend),Math.sin(bend),.08)
        else if(config.drag)lower=V(s*.025,-Math.cos(bend),.62*Math.sin(bend))
        else lower=V(config.cross?-s*.65*p:s*.01,-Math.cos(upperAngle+bend),Math.sin(upperAngle+bend))
        arm(side,upper,lower)
        let twist=config.grip==='neutral'?s*Math.PI/2:config.grip==='pronated'?0:Math.PI
        if(config.grip==='ez')twist=Math.PI-s*.48
        if(config.supinate)twist=s*Math.PI/2 + (Math.PI-s*Math.PI/2)*p
        if(config.zottman){
          // Turn the grip near the top, then rotate back near the bottom.
          const turn=t<.42?0:t<.5?ease((t-.42)/.08):t<.92?1:1-ease((t-.92)/.08)
          twist=Math.PI*(1-turn)
        }
        palm(side,lower,twist,.82)
      }
      load()
    },config.alternate?4:3)
  }
  const low=V(0,.16,.8),behindLow=V(.14,.16,-.82)
  curl(97,{kind:'barbell'})
  curl(98,{kind:'ez',grip:'ez'})
  curl(99,{kind:'barbell',pose:'preacher'})
  curl(100,{kind:'barbell',drag:true})
  curl(101,{kind:'dumbbell'})
  curl(102,{kind:'dumbbell',alternate:true,supinate:true})
  curl(103,{kind:'dumbbell',pose:'incline'})
  curl(104,{kind:'dumbbell',pose:'preacher',one:true})
  curl(105,{kind:'dumbbell',pose:'concentration',one:true})
  curl(106,{kind:'dumbbell',pose:'spider'})
  curl(107,{kind:'dumbbell',grip:'neutral'})
  curl(108,{kind:'dumbbell',grip:'neutral',cross:true,alternate:true})
  curl(109,{kind:'dumbbell',zottman:true})
  curl(110,{kind:'kettlebell',grip:'neutral'})
  curl(111,{kind:'cable',bar:true,anchors:[low]})
  curl(112,{kind:'cable',one:true,pose:'behind',anchors:[behindLow]})
  curl(113,{kind:'cable',high:true,anchors:[V(.91,1.35,0),V(-.91,1.35,0)]})
  curl(114,{kind:'cable',rope:true,grip:'neutral',anchors:[low]})
  curl(115,{kind:'cable',pose:'preacher',bar:true,anchors:[V(0,.16,.94)]})
  curl(116,{kind:'machine',pose:'preacher',bar:true,anchors:[V(.64,.82,.22)]})
  curl(117,{kind:'band',anchors:[V(.17,.025,.07),V(-.17,.025,.07)]})
  curl(118,{kind:'band',grip:'neutral',anchors:[V(.17,.025,.07),V(-.17,.025,.07)]})
  curl(264,{kind:'barbell',grip:'pronated'})
  function pressNarrow(id, kind) {
    let load
    register(id,()=>{
      flatBench()
      if(kind==='smith') for(const s of [-1,1]){
        rod(equipment,V(s*.63,.06,-1.23),V(s*.63,1.62,-1.23),.025,steel)
        box(equipment,[.19,.06,.7],[s*.63,.03,-1.23],dark)
        box(equipment,[.16,.045,.14],[s*.63,.68,-1.23],dark)
      }
      load=resistance({kind,width:.35})
      return camera(V(0,.62,-.9),1.05,V(3.2,2.1,1.4))
    },t=>{
      reset(-Math.PI/2,.585,0)
      const p=wave(t)
      for(const [side,s] of sides){
        legs(side,V(s*.21,.069,-.32),V(s*.15,1,.5))
        if(kind==='smith'){
          armTo(side,V(s*.17,1.035-.26*p,-1.23),V(s*.12,-.09,1),V(0,1,0))
          palm(side,V(0,1,0),0,.85)
        }else{
          const upper=V(s*.025,.24-.24*p,.015+.23*p)
          const lower=V(0,1,0)
          arm(side,upper,lower,lower)
          palm(side,lower,kind==='dumbbell'?s*Math.PI/2:0,.85)
        }
      }
      load()
    })
  }
  pressNarrow(119,'barbell')
  pressNarrow(120,'smith')
  pressNarrow(121,'dumbbell')

  // Body-weight triceps movements: keep support contacts fixed, and lower
  // the body by elbow flexion rather than moving the hands with it.
  function highPlank(height=.24, width=.22, climb=false){
    // Interpolate actual shoulder and pelvis heights; the trunk remains
    // straight and the supporting toes stay on the mat throughout a rep.
    const f=(height-.08)/.17
    const hipY=climb?.49:.255+.18*f
    const shoulderY=.185+.335*f
    const pitch=Math.asin(Math.max(-.95,Math.min(.95,(shoulderY-hipY)/.44)))
    const ankleY=.215, ankleZ=.08
    const thighZ=.894*Math.cos(pitch)-.005*Math.sin(pitch)
    const legZ=Math.sqrt(.827**2-(hipY-ankleY)**2)
    reset(Math.PI/2-pitch,hipY-.899*Math.sin(pitch)+.005*Math.cos(pitch),ankleZ+legZ-thighZ)
    for(const [side,s] of sides)
      legs(side,V(s*width,ankleY,ankleZ),V(s*.08,-1,0),1.1)
  }
  function flattenHand(side,direction){
    const s=side==='l'?1:-1
    const y=direction.clone().normalize()
    const x=V(0,1,0).cross(y).normalize()
    const z=x.clone().cross(y)
    const q=Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z))
    setWorldQ('hand_'+side,q.multiply(Q().setFromAxisAngle(axisY,-s*.61)))
    // The approved rig's resting fingers fan and curve. Level their distal
    // joints so the supporting palm is flat instead of balancing on a thumb.
    for(const finger of ['index','middle','ring','pinky','thumb']){
      for(let n=1;n<=2;n++){
        const joint=finger+'_0'+n+'_'+side
        const next=finger+'_0'+(n+1)+'_'+side
        const origin=worldP(joint)
        const delta=worldP(next).sub(origin)
        const length=delta.length()
        const vertical=Math.max(-.5,Math.min(.5,(.039-origin.y)/length))
        const target=V(delta.x,0,delta.z).normalize().multiplyScalar(Math.sqrt(1-vertical**2)).add(V(0,vertical,0))
        setWorldQ(joint,Q().setFromUnitVectors(delta.normalize(),target).multiply(worldQ(joint)))
      }
    }
  }
  function plantHand(side,s,wrist,diamond=false){
    const direction=diamond?V(-s*.6,0,1):V(0,0,1)
    wrist.y=.047
    armTo(side,wrist,V(s*.16,0,-1),direction)
    flattenHand(side,direction)
  }
  function pushup(id,diamond=false){
    register(id,()=>{
      box(equipment,[.77,.022,1.9],[0,.011,.75],carpet)
      return camera(V(0,.4,.76),.88,V(3.5,1.55,2.3))
    },t=>{
      const p=wave(t)
      highPlank(.25-.145*p,.15)
      for(const [side,s] of sides)plantHand(side,s,V(s*(diamond?.07:.135),.055,1.30),diamond)
    },3)
  }
  pushup(122)
  pushup(123,true)

  function dips(id,assisted=false,benchDip=false,machine=false){
    let aid,lever=[]
    register(id,()=>{
      lever=[]
      if(benchDip){
        box(equipment,[.65,.085,.40],[0,.4475,-.18],pad)
        for(const s of [-1,1]){
          box(equipment,[.06,.39,.08],[s*.23,.245,-.18],steel)
          box(equipment,[.2,.05,.44],[s*.23,.025,-.18],dark)
        }
      }else if(machine){
        seatBack(.44,-.09,0)
        cableTower(.65,-.15,1.35)
        for(const s of [-1,1]){
          const g = new T.Group()
          rod(g,V(0,0,0),V(0,0,.42),.028,steel)
          rod(g,V(-.045,0,.42),V(.045,0,.42),.021,rubber)
          g.position.set(s*.35,.76,-.13)
          equipment.add(g);lever.push([s,g])
        }
      }else {
        for(const s of [-1,1]){
          rod(equipment,V(s*.32,.045,-.43),V(s*.32,1.09,-.43),.046,steel)
          rod(equipment,V(s*.32,1.09,-.43),V(s*.32,1.09,.33),.031,rubber)
          box(equipment,[.3,.065,.75],[s*.32,.032,-.14],dark)
        }
        if(assisted){
          cableTower(.71,-.48,2.12)
          aid=box(equipment,[.44,.08,.28],[0,.59,.06],pad)
          rod(equipment,V(0,.05,-.5),V(0,1.32,-.5),.025,steel)
        }
      }
      return camera(V(0,benchDip?.63:1.05,.1),benchDip?.86:1.2)
    },t=>{
      const p=wave(t)
      if(benchDip){
        reset()
        setWorldP('pelvis',V(0,.54-.22*p,.19))
        for(const [side,s] of sides){
          legs(side,V(s*.18,.069,.81),V(s*.08,1,.5))
          armTo(side,V(s*.24,.54,-.10),V(s*.08,0,-1),V(0,0,1))
          palm(side,V(0,0,1),0,.08)
        }
      }else if(machine){
        seated(.02,-.09,.535,.21,.43)
        for(const [s,g] of lever){
          g.rotation.x= -.63 + .95*p
          g.updateMatrixWorld(true)
          const side=s===1?'l':'r', target=g.localToWorld(V(0,.082,.42))
          armTo(side,target,V(s*.12,0,-1),V(0,-1,0))
          palm(side,V(0,-1,0),0,.8)
        }
      }else{
        reset()
        setWorldP('pelvis',V(0,1.235-.225*p,.05))
        for(const [side,s] of sides){
          const ankle=assisted?V(s*.15,.53-.225*p,-.25):V(s*.15,.53-.225*p,-.12)
          legs(side,ankle,V(s*.08,0,1),-.2)
          armTo(side,V(s*.32,1.19,.035),V(s*.12,0,-1),V(0,-1,0))
          palm(side,V(0,-1,0),s*Math.PI/2,.88)
        }
        if(aid){
          const knee=worldP('calf_l').add(worldP('calf_r')).multiplyScalar(.5)
          aid.position.set(0,knee.y-.065,knee.z)
        }
      }
    },3)
  }
  dips(124)
  dips(125,false,true)
  dips(126,true)
  dips(127,false,false,true)
  // Triceps extensions, with supported shoulder position and moving forearm.
  function extension(id,config){
    let load,common
    register(id,()=>{
      if(config.pose==='lying') flatBench()
      if(config.pose==='seated') seatBack(.44,-.045,0,.55)
      if(config.pose==='machine') preacher(true)
      if(config.shared){
        common=config.kind==='kettlebell'?kettlebell(true):dumbbell()
      }else load=resistance(config)
      return camera(config.pose==='lying'?V(0,.76,-.98):V(0,config.overhead?1.02:.83,.08),config.overhead?1.20:1.05,V(3.4,1.45,3.1))
    },t=>{
      const p=wave(t)
      if(config.pose==='lying') reset(-Math.PI/2,.585,0)
      else if(config.pose==='seated') seated(0,-.045)
      else if(config.pose==='machine') seated(.09,-.05)
      else standing(config.pose==='hinge'?.78:config.pose==='lean'?.27:.02,config.pose==='hinge'?.075:0,config.pose==='hinge'?-.08:0,config.pose==='lean'?.12:0)
      for(const [side,s] of sides){
        if(config.pose==='lying')legs(side,V(s*.21,.069,-.32),V(s*.15,1,.5))
        if(config.one&&side==='r'){neutralArm(side,s);continue}
        let upper,lower
        if(config.overhead||config.pose==='lying'){
          // Arms point upward, or upward/forward for the cable variant, then
          // the elbows flex toward the back of the head without shoulder swing.
          const angle=config.pose==='lean'?.34:config.pose==='lying'?-.10:0
          const flex=config.overhead?1.96:1.58
          upper=V(config.shared?-s*.18:s*.035,Math.cos(angle),Math.sin(angle))
          lower=V(config.shared?-s*.08:0,Math.cos(angle-flex*p),Math.sin(angle-flex*p))
        }else if(config.pose==='hinge'){
          upper=V(s*.045,-.18,-.92)
          const a=.16+1.19*p
          lower=V(s*.012,-Math.cos(a),-Math.sin(a))
        }else if(config.pose==='machine'){
          upper=V(s*.025,-.55,.84)
          const a=.92-2.04*p
          lower=V(s*.01,Math.sin(a),Math.cos(a))
        }else{
          upper=V(s*.025,-1,.03)
          const a=.06+1.72*p
          lower=V(config.rope?s*.16*(1-p):0,-Math.cos(a),Math.sin(a))
        }
        arm(side,upper,lower)
        let twist=config.grip==='neutral'?s*Math.PI/2:config.grip==='supine'?Math.PI:0
        if(config.shared)twist=s*Math.PI/2
        palm(side,lower,twist,.85)
      }
      if(common){
        // Both wrists converge onto the same object. For a vertical dumbbell
        // the hands cup the sides of one head; the kettlebell uses a wide
        // horizontal crossbar with one hand on each half.
        const dir=V(0,Math.cos(-1.96*p),Math.sin(-1.96*p))
        const midpoint=worldP('hand_l').add(worldP('hand_r')).multiplyScalar(.5)
        const half=config.kind==='dumbbell'?.076:.055
        for(const [side,s] of sides){
          armTo(side,midpoint.clone().add(V(s*half,0,0)),V(s*.16,1,.12),dir)
          palm(side,dir,config.kind==='dumbbell'?-s*Math.PI/2:0,.65)
        }
        common.position.copy(center('l')).add(center('r')).multiplyScalar(.5)
        if(config.kind==='dumbbell'){
          common.quaternion.setFromUnitVectors(V(1,0,0),dir)
          common.position.addScaledVector(dir,.105)
        }else common.rotation.set(0,0,0)
      }else load()
    },3)
  }
  extension(128,{kind:'barbell',pose:'lying',width:.34})
  extension(129,{kind:'ez',pose:'seated',overhead:true,width:.33})
  extension(130,{kind:'dumbbell',pose:'lying',grip:'neutral'})
  extension(131,{kind:'dumbbell',pose:'seated',overhead:true,shared:true})
  extension(132,{kind:'dumbbell',overhead:true,one:true,grip:'neutral'})
  extension(133,{kind:'dumbbell',pose:'hinge',grip:'neutral'})
  extension(134,{kind:'kettlebell',overhead:true,shared:true})
  extension(135,{kind:'cable',bar:true,anchors:[V(0,1.86,.86)]})
  extension(136,{kind:'cable',rope:true,grip:'neutral',anchors:[V(0,1.86,.86)]})
  extension(137,{kind:'cable',one:true,grip:'supine',anchors:[V(0,1.86,.86)]})
  extension(138,{kind:'cable',pose:'lean',overhead:true,rope:true,grip:'neutral',anchors:[V(0,1.38,-.88)]})
  extension(139,{kind:'cable',pose:'hinge',one:true,grip:'neutral',anchors:[V(.14,.16,.94)]})
  extension(140,{kind:'machine',pose:'machine',bar:true,anchors:[V(.64,.82,.22)]})
  extension(141,{kind:'band',anchors:[V(0,1.96,.86)]})
  extension(142,{kind:'band',overhead:true,anchors:[V(0,.08,-.88)]})

  // Supine abdominal motion: use successive world-space spine rotations so
  // the pelvis need not translate during a short crunch.
  function supine(incline=0,y=.122,z=0){
    reset(-Math.PI/2+incline,y,z)
  }
  function bentSupine(feetZ=-.30,feetY=.093){
    for(const [side,s] of sides)
      legs(side,V(s*.19,feetY,feetZ),V(s*.06,1,.5))
  }
  function spinalFlex(amount, twist=0, twistAxis=axisZ, pitch=0){
    const names=['spine_01','spine_02','spine_03']
    names.forEach((name,i)=>{
      const k=[.28,.62,1][i]
      const turn=Q().setFromAxisAngle(twistAxis,twist*k)
      const flex=Q().setFromAxisAngle(axisX,pitch+amount*k)
      setWorldQ(name,turn.multiply(flex).multiply(baseQ(name)))
    })
  }
  function handsChest(weighted=false){
    const middle=worldP('spine_03').lerp(worldP('neck_01'),.30)
    // In supine orientation the front of the chest is +Y. As it curls, that
    // normal rotates toward +Z with the thoracic spine.
    const bodyFront=V(0,0,1).applyQuaternion(holder.quaternion)
    for(const [side,s] of sides){
      const point=middle.clone().addScaledVector(bodyFront,.16)
      point.x+=weighted?s*.065:-s*.09
      const direction=weighted?V(-s*.75,.06,.08):V(-s,.03,.08)
      armTo(side,point,V(s*.8,.15,.2),direction)
      palm(side,direction,s*Math.PI/2,weighted?.75:.08)
    }
  }
  function handsHead(){
    const head=worldP('head')
    for(const [side,s] of sides){
      const point=head.clone().add(V(s*.14,.025,.065))
      armTo(side,point,V(s,.12,.26),V(0,0,-1))
      palm(side,V(0,0,-1),s*Math.PI/2,.02)
    }
  }
  function raisedLeg(side,s,angle,knee=0,footPitch=null){
    // +angle flexes the hip forward in upright or supine world space. The
    // calf can independently flex toward the body with knee bend.
    const thigh=V(s*.035,-Math.cos(angle),Math.sin(angle))
    const lower=V(s*.02,-Math.cos(angle-knee),Math.sin(angle-knee))
    orient('thigh_'+side,thigh)
    orient('calf_'+side,lower)
    setWorldQ('foot_'+side,Q().setFromAxisAngle(axisX,footPitch??(-angle+knee)).multiply(rest.get('foot_'+side).worldQ))
  }
  function supineLeg(side,s,raise,knee=0){
    // Feet point along +Z in the initial lying position.
    const angle=Math.PI/2+raise
    raisedLeg(side,s,angle,knee,-Math.PI/2+raise-knee)
  }
  function crunch(id,config={}){
    let bell
    register(id,()=>{
      if(config.incline){
        const b=box(equipment,[.37,.075,1.82],[0,.39,-.79],pad)
        b.rotation.x=-.30
        rod(equipment,V(0,.05,-1.38),V(0,.195,-1.38),.05,steel)
        rod(equipment,V(0,.05,-.12),V(0,.57,-.12),.05,steel)
        rod(equipment,V(-.29,.61,-.20),V(.29,.61,-.20),.065,rubber)
        rod(equipment,V(-.29,.72,-.06),V(.29,.72,-.06),.055,rubber)
        box(equipment,[.6,.06,.14],[0,.03,-1.38],dark)
        box(equipment,[.6,.06,.14],[0,.03,-.12],dark)
      }else supportMat()
      if(config.weight)bell=dumbbell()
      return camera(V(0,config.incline?.63:.34,-.71),config.incline?1.05:.88,V(3.5,1.59,1.5))
    },t=>{
      const phase=wave(t)
      const alternating=config.oblique?Math.sin(tau*t):0
      const p=config.oblique?Math.abs(alternating):phase
      supine(config.incline?-.30:0,config.incline?.69:.122,config.incline?-.08:0)
      if(config.full){
        const pelvis=worldP('pelvis')
        // The pelvis rotates above a fixed seat/floor while the feet stay put.
        tiltPelvis(.78*p,pelvis)
        spinalFlex(.35*p,0,axisZ,.78*p)
      }else spinalFlex((config.oblique?.37:.43)*p,config.oblique?.42*alternating:0)
      bentSupine(config.incline?-.20:-.30,config.incline?.65:.093)
      if(config.oblique)handsHead();else handsChest(!!config.weight)
      if(bell){
        bell.position.copy(center('l')).add(center('r')).multiplyScalar(.5)
        bell.quaternion.setFromUnitVectors(V(1,0,0),center('l').sub(center('r')).normalize())
      }
    },config.oblique?4:3)
  }
  crunch(229)
  crunch(231,{oblique:true})
  crunch(233,{full:true})
  crunch(234,{full:true,incline:true})
  crunch(235,{weight:true})

  function reverseCrunch(){
    register(230,()=>{supportMat();return camera(V(0,.42,-.73),.88,V(3.3,1.45,1.6))},t=>{
      const p=wave(t)
      supine()
      const pelvis=worldP('pelvis').add(V(0,.068*p,-.04*p))
      tiltPelvis(-.37*p,pelvis)
      for(const [i,name] of ['spine_01','spine_02','spine_03'].entries())
        setWorldQ(name,Q().setFromAxisAngle(axisX,-p*[.30,.18,.0][i]).multiply(baseQ(name)))
      for(const [side,s] of sides){
        supineLeg(side,s,1.45+.38*p,1.51)
        arm(side,V(s*.38,0,.92),V(s*.08,0,1))
        palm(side,V(0,0,1),0,.04)
      }
    },3)
  }
  reverseCrunch()
  function bicycle(){
    register(232,()=>{supportMat();return camera(V(0,.43,-.78),.9,V(3.4,1.65,1.5))},t=>{
      supine()
      const twist=Math.sin(tau*t)
      spinalFlex(.44,.42*twist)
      for(const [side,s] of sides){
        const p=(1+s*twist)/2
        supineLeg(side,s,.13+1.32*p,.09+1.42*p)
      }
      handsHead()
    },4)
  }
  bicycle()
  function machineCrunch(){
    let bar,lever,crossLever
    register(236,()=>{
      seatBack(.44,-.05,0,.5)
      cableTower(.69,-.11,1.5)
      for(const s of [-1,1])box(equipment,[.25,.07,.30],[s*.24,.095,.44],rubber)
      bar= new T.Group()
      rod(bar,V(-.27,0,0),V(.27,0,0),.03,rubber)
      rod(bar,V(-.29,0,0),V(-.36,.38,-.12),.027,steel)
      rod(bar,V(.29,0,0),V(.36,.38,-.12),.027,steel)
      equipment.add(bar)
      const anchor=V(.69,1.42,-.11)
      rod(equipment,anchor,V(-.43,1.42,-.11),.035,steel)
      lever=dynamicLine(steel,.027)
      crossLever=dynamicLine(steel,.027)
      return camera(V(0,.85,.04),1.05)
    },t=>{
      seated(.04,-.05)
      for(const [side,s] of sides)legs(side,V(s*.24,.199,.44),V(s*.15,1,.8))
      const p=wave(t)
      spinalFlex(.66*p)
      const chest=worldP('neck_01')
      for(const [side,s] of sides){
        const wrist=chest.clone().add(V(s*.25,-.10,.14))
        armTo(side,wrist,V(s*.5,-.2,-.1),V(0,0,1))
        palm(side,V(0,0,1),0,.82)
      }
      bar.position.copy(center('l')).add(center('r')).multiplyScalar(.5)
      bar.rotation.x=.65*p
      bar.updateMatrixWorld(true)
      lever(V(.69,1.42,-.11),bar.localToWorld(V(.36,.38,-.12)))
      crossLever(V(-.43,1.42,-.11),bar.localToWorld(V(-.36,.38,-.12)))
    },3)
  }
  machineCrunch()
  function kneelingCrunch(id,band=false){
    let lines=[],handles=[]
    const anchor=V(0,1.91,.86)
    register(id,()=>{
      lines=[];handles=[]
      box(equipment,[.71,.022,.85],[0,.011,.06],carpet)
      if(band)bandAnchor(anchor);else cableTower(0,.86,2.03)
      for(const [side] of sides){lines.push([side,dynamicLine(band?bandMat:cableMat,band?.014:.008)]);handles.push([side,ropeHandle()])}
      return camera(V(0,.89,.18),1.13)
    },t=>{
      reset()
      const p=wave(t)
      setWorldP('pelvis',V(0,.48,-.17))
      for(const [side,s] of sides){
        orient('thigh_'+side,V(s*.035,-1,.07));orient('calf_'+side,V(0,.02,-1))
        setWorldQ('foot_'+side,Q().setFromAxisAngle(axisX,Math.PI).multiply(rest.get('foot_'+side).worldQ))
      }
      spinalFlex(.91*p)
      const head=worldP('head')
      for(const [side,s] of sides){
        const point=head.clone().add(V(s*.145,-.115,.12))
        armTo(side,point,V(s*.4,-.35,.6),V(0,1,.1))
        palm(side,V(0,1,.1),s*Math.PI/2,.85)
      }
      for(const [side,p] of handles)setSingle(p,side)
      for(const [side,line] of lines)line(anchor,center(side))
    },3)
  }
  kneelingCrunch(237)
  kneelingCrunch(238,true)
  function hanging(id,config={}){
    const barY=2.13
    register(id,()=>{
      for(const s of [-1,1]){
        rod(equipment,V(s*.72,.04,-.2),V(s*.72,barY,-.2),.033,steel)
        box(equipment,[.28,.07,.62],[s*.72,.035,-.2],dark)
        rod(equipment,V(s*.72,barY,-.2),V(s*.72,barY,.08),.027,steel)
      }
      rod(equipment,V(-.76,barY,.08),V(.76,barY,.08),.026,rubber)
      return camera(V(0,1.12,.14),1.19)
    },t=>{
      reset()
      const p=wave(t)
      setWorldP('pelvis',V(config.one?.19:0,1.12+.003*Math.sin(tau*t),0))
      for(const [side,s] of sides){
        if(config.one&&side==='r'){neutralArm(side,s);continue}
        const x=config.one?.32:s*.24
        armTo(side,V(x,barY-.106,.054),V(s*.06,-.1,.2),V(0,1,0))
        palm(side,V(0,1,0),0,.85)
      }
      for(const [side,s] of sides){
        if(config.raise==='straight')raisedLeg(side,s,.07+1.43*p,.08)
        else if(config.raise==='knees')raisedLeg(side,s,.06+1.45*p,.12+1.42*p)
        else raisedLeg(side,s,.08,.24)
      }
    },config.raise?3:4)
  }
  hanging(239,{raise:'straight'})
  hanging(240,{raise:'knees'})
  hanging(267)
  hanging(268,{one:true})
  function legRaise(id,config={}){
    register(id,()=>{supportMat();return camera(V(0,.42,-.74),.91,V(3.4,1.45,1.6))},t=>{
      const p=wave(t)
      supine()
      for(const [side,s] of sides){
        if(config.scissors){
          const v=.5+.5*s*Math.sin(2*tau*t)
          supineLeg(side,s,.14+.51*v,.055)
        } else supineLeg(side,s,(config.hollow?.37:.06+(config.vup?1.05:1.48)*p),.045)
        if(config.vup){
          spinalFlex(.78*p)
          arm(side,V(s*.09,.26+.62*p,.53),V(s*.03,.18,.87))
          palm(side,V(0,.19,1),0,.06)
        }else if(config.hollow){
          spinalFlex(.34+.015*Math.sin(tau*t))
          arm(side,V(s*.1,.13,-.91),V(s*.03,.08,-.98))
          palm(side,V(0,.08,-1),0,.04)
        }else{
          arm(side,V(s*.32,0,1),V(s*.08,0,1))
          palm(side,V(0,0,1),0,.03)
        }
      }
    },config.scissors||config.hollow?4:3)
  }
  legRaise(241)
  legRaise(242,{vup:true})
  legRaise(244,{scissors:true})
  legRaise(256,{hollow:true})
  function deadBug(){
    register(243,()=>{supportMat();return camera(V(0,.43,-.73),.9,V(3.4,1.58,1.5))},t=>{
      supine()
      const pL=t<.5?wave(t*2):0,pR=t>=.5?wave((t-.5)*2):0
      for(const [side,s] of sides){
        const leg=side==='l'?pL:pR,armPhase=side==='l'?pR:pL
        supineLeg(side,s,1.53-1.31*leg,1.48*(1-leg))
        const direction=V(s*.065,Math.cos(1.44*armPhase),-Math.sin(1.44*armPhase))
        arm(side,direction,direction)
        palm(side,direction,0,.04)
      }
    },4)
  }
  deadBug()
  function plank(id,config={}){
    let bell
    register(id,()=>{
      box(equipment,[.83,.022,1.95],[0,.011,.73],carpet)
      if(config.drag)bell=kettlebell()
      return camera(V(0,.37,.73),.88,V(3.5,1.5,2.3))
    },t=>{
      if(config.side){
        reset()
        const lean=Q().setFromAxisAngle(axisX,Math.PI/2-.16)
        const roll=Q().setFromAxisAngle(axisY,Math.PI/2)
        holder.quaternion.copy(lean.multiply(roll))
        holder.position.set(0,.26,0)
        update()
        const breathing=.004*Math.sin(tau*t)
        setWorldP('pelvis',worldP('pelvis').add(V(0,breathing,0)))
        // The bottom elbow supports the shoulder; feet stack on their edges
        // instead of following the wide standing bind-pose stance.
        for(const [side] of sides){
          const direction=side==='r'?V(0,-.26,-.966):V(0,-.425,-.905)
          orient('thigh_'+side,direction)
          orient('calf_'+side,direction)
          setWorldQ('foot_'+side,baseQ('foot_'+side))
        }
        orient('upperarm_r',V(0,-1,0))
        orient('lowerarm_r',V(1,0,0))
        flattenHand('r',V(1,0,0))
        const hip=worldP('pelvis')
        armTo('l',hip.clone().add(V(.01,.16,.09)),V(-.2,.85,0),V(0,0,-1))
        palm('l',V(0,0,-1),Math.PI/2,.02)
        return
      }
      let level=config.low?0:1
      let liftL=level,liftR=level
      if(config.updown){
        // A full cycle: left palm, right palm, left forearm, right forearm.
        const u=t*4
        liftL=u<1?ease(u):u<2?1:u<3?1-ease(u-2):0
        liftR=u<1?0:u<2?ease(u-1):u<3?1:1-ease(u-3)
        level=(liftL+liftR)/2
      }
      const height=.145+.105*level+(config.low?.004*Math.sin(tau*t):0)
      highPlank(height,config.drag?.28:config.tap?.25:.16,config.climb)
      for(const [side,s] of sides){
        if(config.climb){
          const lift=side==='l'?(t<.5?wave(t*2):0):(t>=.5?wave((t-.5)*2):0)
          if(lift>.0001){
            const thigh=worldP('calf_'+side).sub(worldP('thigh_'+side)).normalize()
            const initial=Math.atan2(-thigh.y,-thigh.z)
            const angle=initial+(Math.PI-.45-initial)*lift
            orient('thigh_'+side,V(s*.04,-Math.sin(angle),-Math.cos(angle)))
            const knee=worldP('calf_'+side)
            const shin=bones.get('foot_'+side).position.length()
            const y=Math.max(-.95,Math.min(.95,(.215+.04*lift-knee.y)/shin))
            orient('calf_'+side,V(0,y,-Math.sqrt(1-y*y)))
            setWorldQ('foot_'+side,Q().setFromAxisAngle(axisX,1.1-.45*lift).multiply(rest.get('foot_'+side).worldQ))
          }
        }
        const l=side==='l'?liftL:liftR
        const wrist=V(s*.225,.055,1.30+.17*(1-l))
        if(config.tap){
          const active=side==='l'?t<.5:t>=.5
          const amount=active?wave(side==='l'?t*2:(t-.5)*2):0
          wrist.lerp(worldP(side==='l'?'upperarm_r':'upperarm_l').add(V(-s*.02,.055,.055)),amount)
          const direction=V(-s*.45*amount,0,1-.5*amount)
          if(amount<.001)plantHand(side,s,wrist)
          else{
            armTo(side,wrist,V(s*.14,-.45,-.7),direction)
            palm(side,direction,0,0)
          }
        }else if(config.drag){
          const cycle=t<.5?t*2:(t-.5)*2, active=t<.5?'l':'r'
          const crossing=ease((cycle-.24)/.50)
          const start=t<.5?-.28:.28,end=-start
          const x=start+(end-start)*crossing
          const handleY=.267
          bell.position.set(x,handleY,1.15)
          bell.rotation.set(0,Math.PI/2,0)
          if(side===active){
            const contact=V(x,handleY+.106,1.15)
            const reach=cycle<.24?ease(cycle/.24):cycle<.74?1:1-ease((cycle-.74)/.26)
            wrist.lerp(contact,reach)
            const direction=V(0,-reach,1-reach)
            if(reach<.001)plantHand(side,s,wrist)
            else{
              armTo(side,wrist,V(s*.26,-.4,-.75),direction)
              palm(side,direction,s*Math.PI/2,.85*reach)
            }
          }else plantHand(side,s,wrist)
        }else if(l<.001){
          const shoulder=worldP('upperarm_'+side)
          const elbow=V(s*.22,.060,shoulder.z)
          orient('upperarm_'+side,elbow.clone().sub(shoulder))
          orient('lowerarm_'+side,V(s*.015,0,1))
          flattenHand(side,V(0,0,1))
        }else plantHand(side,s,wrist)
      }
    },config.climb?3:4)
  }
  plank(245,{low:true})
  plank(246,{side:true,low:true})
  plank(247,{tap:true})
  plank(248,{updown:true})
  plank(249,{climb:true})
  plank(255,{drag:true})
  function russianTwist(){
    register(250,()=>{
      box(equipment,[.77,.022,1.5],[0,.011,.25],carpet)
      return camera(V(0,.63,.19),.88)
    },t=>{
      reset(-.48)
      setWorldP('pelvis',V(0,.13,0))
      for(const [side,s] of sides)
        legs(side,V(s*.16,.093,.55),V(s*.09,1,.45))
      const turn=.62*Math.sin(tau*t)
      spinalFlex(0,turn,V(0,1,0))
      const chest=worldP('spine_03').add(V(0,.08,0))
      const target=V(0,.01,.28).applyAxisAngle(axisY,turn).add(chest)
      for(const [side,s] of sides){
        const wrist=target.clone().add(V(s*.06,0,.0).applyAxisAngle(axisY,turn))
        const direction=V(-s*.38,0,1).applyAxisAngle(axisY,turn)
        armTo(side,wrist,V(s*.36,-.22,0),direction)
        palm(side,direction,s*Math.PI/2,.08)
      }
    },4)
  }
  russianTwist()
  function rotation(id,low=false,pallof=false){
    let line,gripBar
    const anchor=pallof?V(.98,1.16,.04):V(.99,low?.16:1.90,.1)
    register(id,()=>{
      if(pallof)bandAnchor(anchor);else cableTower(anchor.x,anchor.z)
      line=dynamicLine(pallof?bandMat:cableMat,pallof?.013:.008)
      gripBar=handle()
      return camera(V(.21,.94,.02),1.12)
    },t=>{
      standing(.025,.055)
      const p=wave(t),turn=pallof?0:.60-1.18*p
      if(!pallof)spinalFlex(0,turn,axisY)
      const target=pallof?V(0,1.18,.13+.38*p):
        low?V(.48-.94*p,.78+.72*p,.36):V(.48-.94*p,1.50-.72*p,.36)
      for(const [side,s] of sides){
        const wrist=target.clone().add(V(s*.055,0,-.05))
        armTo(side,wrist,V(s*.25,-.30,0),V(0,0,1))
        palm(side,V(0,0,1),s*Math.PI/2,.85)
      }
      gripBar.position.copy(center('l')).add(center('r')).multiplyScalar(.5)
      gripBar.quaternion.copy(worldQ('hand_l'))
      line(anchor,gripBar.position)
    },3)
  }
  rotation(251)
  rotation(252,true)
  rotation(254,false,true)
  function sideBend(){
    let db
    register(253,()=>{
      db=dumbbell()
      return camera(V(0,.86,.05),1.02)
    },t=>{
      standing()
      const p=wave(t),a=-.36*p
      for(const [i,name] of ['spine_01','spine_02','spine_03'].entries())
        setWorldQ(name,Q().setFromAxisAngle(axisZ,a*[.3,.65,1][i]).multiply(baseQ(name)))
      neutralArm('l',1,V(.06,-1,.03))
      palm('l',V(.03,-1,0),Math.PI/2,.85)
      const hip=worldP('pelvis').add(V(-.15,.055,.03))
      armTo('r',hip,V(-1,-.4,0),V(0,-1,0))
      palm('r',V(0,-1,0),-Math.PI/2,.05)
      setSingle(db,'l')
    },3)
  }
  sideBend()

  // Forearms: animate the wrist (and forearm axial rotation where applicable)
  // while the upper arm and support position remain constant.
  function wristExercise(id,config={}){
    let load
    register(id,()=>{
      if(!config.behind)basicSeat(.44,.0)
      load=resistance(config)
      return camera(V(0,config.behind?.84:.64,.22),config.behind?1.03:.83,V(config.behind?3.5:3.1,1.7,config.behind?-2.8:3.4))
    },t=>{
      const p=wave(t)
      if(config.behind)standing()
      else seated(.64,0,.535,.23,.59)
      for(const [side,s] of sides){
        if(config.one&&side==='r'){armTo(side,V(-.23,.58,.49),V(-.18,-.4,.1),V(0,0,1));flattenHand(side,V(0,0,1));continue}
        let upper,lower,direction,twist=config.extensor?0:Math.PI
        if(config.behind){
          upper=V(s*.05,-1,-.16);lower=V(0,-1,-.14)
          const a=.30+.82*p
          direction=V(0,-Math.cos(a),-Math.sin(a))
          twist=0
        }else{
          upper=V(s*.04,-1,-.09);lower=V(s*.025,.04,1)
          const a=-.32+.78*p
          direction=V(0,Math.sin(a),Math.cos(a))
        }
        arm(side,upper,lower,direction)
        if(config.rotation){
          const q=worldQ('lowerarm_'+side)
          const axial=config.rotation==='pronation'?-Math.PI/2*p:Math.PI/2*p
          setWorldQ('lowerarm_'+side,q.multiply(Q().setFromAxisAngle(axisY,axial)))
          twist=config.rotation==='pronation'?Math.PI/2*(1-p):Math.PI/2*(1+p)
          direction=lower
        }
        palm(side,direction,twist,.86)
      }
      load()
    },3)
  }
  wristExercise(257,{kind:'barbell'})
  wristExercise(258,{kind:'barbell',extensor:true})
  wristExercise(259,{kind:'barbell',behind:true})
  wristExercise(260,{kind:'dumbbell',one:true})
  wristExercise(261,{kind:'dumbbell',one:true,extensor:true})
  wristExercise(262,{kind:'dumbbell',one:true,rotation:'pronation'})
  wristExercise(263,{kind:'dumbbell',one:true,rotation:'supination'})
  wristExercise(265,{kind:'cable',bar:true,anchors:[V(0,.14,.94)]})
  wristExercise(266,{kind:'band',extensor:true,anchors:[V(.18,.025,.72),V(-.18,.025,.72)]})
  function carry(id,single=false){
    let loads
    register(id,()=>{
      loads=single?[['l',kettlebell()]]:sides.map(([side])=>[side,dumbbell()])
      return camera(V(0,.86,.08),1.02)
    },t=>{
      reset()
      const phase=(t*2)%1
      setWorldP('pelvis',V(0,.864+.023*Math.sin(2*tau*phase)**2,0))
      for(const [side,s] of sides){
        const p=(phase+(side==='l'?0:.5))%1
        let z,y
        if(p<.63){z=.23-.46*p/.63;y=.069}
        else {const u=(p-.63)/.37;z=-.23+.46*ease(u);y=.069+.095*Math.sin(Math.PI*u)}
        legs(side,V(s*.17,y,z),V(s*.08,0,1),p<.63?-.10+.20*p/.63:.13*Math.sin(Math.PI*(p-.63)/.37))
        const swing=single&&side==='r'?.21*Math.sin(tau*p):0
        neutralArm(side,s,V(s*.055,-1,swing))
        palm(side,V(s*.015,-1,swing),s*Math.PI/2,.84)
      }
      for(const [side,p] of loads)setSingle(p,side,single)
    },3)
  }
  carry(269)
  carry(270,true)
  return result
}
