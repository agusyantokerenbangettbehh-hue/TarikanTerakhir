// === procedural_world.js ===
// Seamless tileable procedural world: multi-octave noise (gunung + punggungan + batu),
// fixed river path with pantai -> tebing curam -> rising hills, and InstancedMesh forest
// placed ONLY on gentle slopes (solid flat colors, NO textures).
function makeProceduralWorld(scene,off){
  const TILE_Z=150,STRIP_N=10,STRIP_Z=TILE_Z/STRIP_N;
  const WIDTH_X=180,SEG_X=96,SEG_Z=6;
  // Area datar: jalan (-5.5..+5.5), rumah kiri (-22..-5.5), rumah kanan (+5.5..+17)
  const FLAT_L=-22.0,FLAT_R=17.0;
  // Sungai jelas di sisi kanan (x = 20..31), tidak nabrak rumah/jalan
  const RIVER_X=25.5,RIVER_HALF=5.5,BEACH_L=3.0,BEACH_R=4.0,CLIFF_W=11.0,WATER_Y=-0.68;
  const TREE_PER_TILE=4000; // total pohon ~4000 per siklus 150m; enteng di HP

  // Periodic (tileable) 2D hash & value noise
  const h2=(ix,iy,px,py)=>{
    const x=((ix%px)+px)%px,y=((iy%py)+py)%py;
    const v=Math.sin(x*127.1+y*311.7+px*13.7)*43758.5453123;
    return v-Math.floor(v);
  };
  const pnoise=(x,y,px,py)=>{
    const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi;
    const u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
    const a=h2(xi,yi,px,py),b=h2(xi+1,yi,px,py),c=h2(xi,yi+1,px,py),d=h2(xi+1,yi+1,px,py);
    return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;
  };
  const pfbm=(u,v,px,py,oct)=>{
    let sum=0,amp=0.5,f=1,norm=0;
    for(let i=0;i<oct;i++){
      sum+=amp*pnoise(u*px*f,v*py*f,px*f,py*f);
      norm+=amp;amp*=0.5;f*=2;
    }
    return sum/norm;
  };
  const pridge=(u,v,px,py)=>{
    const n=pfbm(u,v,px,py,2)*2-1;
    const r=1-Math.abs(n);
    return r*r;
  };

  // Multi-scale terrain height:
  // u in [0,1] maps X across WIDTH_X; v in [0,1] maps Z across TILE_Z (seamless!)
  const terrainHeight=(x,v)=>{
    const u=(x+WIDTH_X/2)/WIDTH_X;
    // 1. Noise besar -> gunung
    const nGunung=pfbm(u,v,2,2,3);
    // 2. Noise sedang -> punggungan tajam (ridge noise)
    const nRidge=pridge(u,v,5,5);
    // 3. Noise kecil -> batu / detail mikro
    const nBatu=pfbm(u,v,16,16,2)*2-1;
    const sm=t=>{const c=Math.max(0,Math.min(1,t));return c*c*(3-2*c)};

    // Jalan raya: rata di bawah aspal (-0.22) supaya aspal tidak ketutup
    if(Math.abs(x)<=4.6)return -0.22;

    // Bahu & area rumah/bangunan kiri (-22..-4.6): rata agar rumah tidak ketimbun gunung
    if(x<=-4.6&&x>=FLAT_L){
      const t=sm((-x-4.6)/1.6);
      return -0.22*(1-t)+(-0.04)*t;
    }

    // Gunung sisi kiri: baru mulai naik setelah melewati seluruh area rumah (x < -22)
    if(x<FLAT_L){
      const dLeft=FLAT_L-x;
      const tL=sm(dLeft/14.0);
      const leftRise=Math.min(34,dLeft*0.48);
      return -0.04+tL*(nGunung*(11+leftRise*0.62)+nRidge*4.0+leftRise*0.36+nBatu*0.38);
    }

    // Bahu & area rumah/bangunan kanan (+4.6..+17): rata & kering
    if(x>=4.6&&x<=FLAT_R){
      const t=sm((x-4.6)/1.6);
      return -0.22*(1-t)+(-0.04)*t;
    }

    // Sungai di sisi kanan (x = RIVER_X = 25.5): pantai kiri -> dasar sungai -> pantai kanan -> tebing -> gunung
    const rx0=RIVER_X-RIVER_HALF; // 20.0 (tepi air kiri)
    const rx1=RIVER_X+RIVER_HALF; // 31.0 (tepi air kanan)
    if(x<rx0){
      // Pantai kiri (17.0..20.0) turun landai dari desa ke air
      const t=sm((x-FLAT_R)/BEACH_L);
      return -0.04*(1-t)+(-1.15)*t+nBatu*0.06;
    }
    if(x<=rx1){
      // Dasar sungai
      const dNorm=Math.abs(x-RIVER_X)/RIVER_HALF;
      return -2.2+1.05*(dNorm*dNorm)+nBatu*0.10;
    }
    if(x<=rx1+BEACH_R){
      // Pantai kanan (31.0..35.0) naik landai dari air ke kaki tebing
      const t=sm((x-rx1)/BEACH_R);
      return -1.15*(1-t)+0.35*t+nBatu*0.08;
    }
    if(x<=rx1+BEACH_R+CLIFF_W){
      // Tebing curam di seberang sungai (35.0..43.0)
      const t=sm((x-(rx1+BEACH_R))/CLIFF_W);
      return 0.35+t*8.8+nRidge*1.6*t+nBatu*0.28;
    }
    // Pegunungan tinggi di belakang tebing kanan (x > 43.0)
    const dFar=x-(rx1+BEACH_R+CLIFF_W);
    const farRise=Math.min(30,dFar*0.42);
    return 9.15+farRise*0.44+nGunung*(10+farRise*0.58)+nRidge*4.5+nBatu*0.45;
  };

    // Solid flat colors (NO textures!)
  const colSand=new THREE.Color(0x8c7f62);
  const colCliff=new THREE.Color(0x4a453f);
  const colGrass=new THREE.Color(0x213c26);
  const colRidge=new THREE.Color(0x2c362e);
  const colPeak=new THREE.Color(0x5b6166);
  const colBed=new THREE.Color(0x1b2b30);

  function buildStripGeo(stripIdx){
    const geo=new THREE.PlaneGeometry(WIDTH_X,STRIP_Z,SEG_X,SEG_Z);
    geo.rotateX(-Math.PI/2);
    const pos=geo.attributes.position;
    const zBase=stripIdx*STRIP_Z;
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),lz=pos.getZ(i);
      const v=((zBase-lz+STRIP_Z/2)/TILE_Z)%1;
      pos.setY(i,terrainHeight(x,v<0?v+1:v));
    }
    geo.computeVertexNormals();
    const nor=geo.attributes.normal;
    const colors=new Float32Array(pos.count*3);
    const tmp=new THREE.Color();
    for(let i=0;i<pos.count;i++){
      const y=pos.getY(i),ny=nor.getY(i);
      if(y<-1.25)tmp.copy(colBed);
      else if(y<0.25)tmp.copy(colSand);
      else if(ny<0.74)tmp.copy(colCliff);
      else if(y>17)tmp.copy(colPeak);
      else if(y>10.5)tmp.copy(colRidge);
      else tmp.copy(colGrass);
      colors[i*3]=tmp.r;colors[i*3+1]=tmp.g;colors[i*3+2]=tmp.b;
    }
    geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
    return geo;
  }
  function makeTileableHeight(size,period,oct){
    const h=new Float32Array(size*size);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      h[y*size+x]=pfbm(x/size,y/size,period,period,oct);
    }
    return h;
  }
  function makeNormalTex(height,size,strength){
    const data=new Uint8Array(size*size*4);
    const at=(x,y)=>height[(((y%size)+size)%size)*size+(((x%size)+size)%size)];
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const dx=(at(x+1,y)-at(x-1,y))*strength;
      const dy=(at(x,y+1)-at(x,y-1))*strength;
      const ln=Math.hypot(dx,dy,1)||1;
      const k=(y*size+x)*4;
      data[k]=Math.round((-dx/ln*0.5+0.5)*255);
      data[k+1]=Math.round((-dy/ln*0.5+0.5)*255);
      data[k+2]=Math.round((1/ln*0.5+0.5)*255);
      data[k+3]=255;
    }
    const t=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
    t.generateMipmaps=true;t.needsUpdate=true;
    return t;
  }
  function makeRockAlbedoTex(height,size){
    const data=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const n=height[y*size+x];
      const strata=0.5+0.5*Math.sin((y/size)*Math.PI*14+n*4.0);
      const tone=0.58+n*0.46+strata*0.12;
      const k=(y*size+x)*4;
      data[k]=Math.min(255,Math.round(88*tone));
      data[k+1]=Math.min(255,Math.round(82*tone));
      data[k+2]=Math.min(255,Math.round(74*tone));
      data[k+3]=255;
    }
    const t=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
    t.generateMipmaps=true;t.needsUpdate=true;
    return t;
  }

  const TEX_SIZE=256;
  const rockH=makeTileableHeight(TEX_SIZE,8,4);
  const rockAlbedoTex=makeRockAlbedoTex(rockH,TEX_SIZE);
  const rockNormalTex=makeNormalTex(rockH,TEX_SIZE,6.5);
  const waterH=makeTileableHeight(TEX_SIZE,6,3);
  const waterNormalTex=makeNormalTex(waterH,TEX_SIZE,4.5);

  // Posisi bulan rendah tepat di depan angkot (-Z), suasana menjelang tengah malam
  const MOON_DIR=new THREE.Vector3(0.12,0.165,-0.979).normalize();

  // Hitung warna langit Rayleigh + Mie scattering SEKALI di awal -> simpan ke DataTexture (HDR scale 0..2.0)
  function bakeAtmosphericSky(w,h){
    const data=new Uint8Array(w*h*4);
    const betaR=[0.28,0.60,1.42]; // Rayleigh (biru lebih kuat)
    const betaM=0.58;            // Mie haze di sekitar bulan
    const gM=0.78;
    const g2=gM*gM;
    const hAvg=[0,0,0];let hCnt=0;

    for(let y=0;y<h;y++){
      const v=(y+0.5)/h;
      const theta=v*Math.PI; // 0 = atas (zenith), PI = bawah
      const sinT=Math.sin(theta),cosT=Math.cos(theta);
      for(let x=0;x<w;x++){
        const u=(x+0.5)/w;
        const phi=(u-0.5)*Math.PI*2.0;
        const dx=Math.sin(phi)*sinT;
        const dy=cosT;
        const dz=-Math.cos(phi)*sinT;

        const elev=Math.max(dy,0.0);
        const opt=1.0/(elev+0.14); // optical depth menuju horizon
        const mu=dx*MOON_DIR.x+dy*MOON_DIR.y+dz*MOON_DIR.z;

        // Rayleigh phase & Mie Henyey-Greenstein phase
        const phaseR=0.75*(1.0+mu*mu);
        const denom=Math.pow(Math.max(0.05,1.0+g2-2.0*gM*mu),1.5);
        const phaseM=0.25*(1.0-g2)/denom;

        // Transmittance & single scattering (menjelang tengah malam)
        const trR=Math.exp(-betaR[0]*opt*0.24);
        const trG=Math.exp(-betaR[1]*opt*0.24);
        const trB=Math.exp(-betaR[2]*opt*0.24);

        const moonStr=0.20;
        let r=(0.004+moonStr*(betaR[0]*phaseR*0.22+betaM*phaseM*0.18)*(1.0-trR));
        let gr=(0.008+moonStr*(betaR[1]*phaseR*0.24+betaM*phaseM*0.20)*(1.0-trG));
        let b=(0.020+moonStr*(betaR[2]*phaseR*0.26+betaM*phaseM*0.24)*(1.0-trB));

        // Glow atmosfer tipis tepat di kaki langit
        const hor=Math.exp(-Math.abs(dy)*8.5);
        r+=hor*(0.014+Math.max(0,mu)*0.028);
        gr+=hor*(0.022+Math.max(0,mu)*0.038);
        b+=hor*(0.042+Math.max(0,mu)*0.056);

        // Bintang halus di langit atas (hilang dekat horizon & dekat silau bulan)
        if(dy>0.12&&mu<0.92){
          const sh=Math.sin(x*127.1+y*311.7)*43758.5453;
          const sf=sh-Math.floor(sh);
          if(sf>0.9965){
            const sb=(sf-0.9965)/0.0035*Math.min(1,(dy-0.12)*3.5);
            r+=sb*0.42;gr+=sb*0.48;b+=sb*0.60;
          }
        }

        // Gelapkan sedikit di bawah horizon
        if(dy<0){const fade=Math.max(0.25,1.0+dy*2.2);r*=fade;gr*=fade;b*=fade;}

        // Rata-rata warna horizon untuk scene.fog (agar objek GLB menyatu juga)
        if(Math.abs(dy-0.05)<0.04){hAvg[0]+=r;hAvg[1]+=gr;hAvg[2]+=b;hCnt++}

        // Simpan dalam rentang 0..2.0 (packed HDR 8-bit aman di semua HP WebGL1)
        const k=(y*w+x)*4;
        data[k]=Math.min(255,Math.round(Math.max(0,r*0.5)*255));
        data[k+1]=Math.min(255,Math.round(Math.max(0,gr*0.5)*255));
        data[k+2]=Math.min(255,Math.round(Math.max(0,b*0.5)*255));
        data[k+3]=255;
      }
    }
    const tex=new THREE.DataTexture(data,w,h,THREE.RGBAFormat);
    tex.wrapS=THREE.RepeatWrapping;tex.wrapT=THREE.ClampToEdgeWrapping;
    tex.minFilter=THREE.LinearFilter;tex.magFilter=THREE.LinearFilter;
    tex.flipY=true;tex.needsUpdate=true;
    const avg=new THREE.Color(hCnt?hAvg[0]/hCnt:0.06,hCnt?hAvg[1]/hCnt:0.10,hCnt?hAvg[2]/hCnt:0.18);
    return {tex,avg};
  }

  const bakedSky=bakeAtmosphericSky(256,128);
  const skyTex=bakedSky.tex;
  if(scene.fog)scene.fog.color.copy(bakedSky.avg);
  scene.background=bakedSky.avg.clone();

  // Sky dome (mengikuti posisi kamera) + disc bulan HDR untuk bloom
  const skyGeo=new THREE.SphereGeometry(220,32,16);
  const skyMat=new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,fog:false,
    uniforms:{uSkyMap:{value:skyTex},uMoonDir:{value:MOON_DIR.clone()}},
    vertexShader:`
      varying vec3 vDir;
      void main(){
        vDir=normalize(position);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }
    `,
    fragmentShader:`
      uniform sampler2D uSkyMap;
      uniform vec3 uMoonDir;
      varying vec3 vDir;
      vec2 eqUv(vec3 d){
        float u=atan(d.x,-d.z)/(2.0*3.14159265)+0.5;
        float v=acos(clamp(d.y,-1.0,1.0))/3.14159265;
        return vec2(u,1.0-v);
      }
      void main(){
        vec3 d=normalize(vDir);
        vec3 col=texture2D(uSkyMap,eqUv(d)).rgb*2.0;
        // Disc bulan HDR + halo corona halus (memicu bloom)
        float mu=max(dot(d,normalize(uMoonDir)),0.0);
        float disc=smoothstep(0.9989,0.99945,mu);
        float halo=pow(mu,96.0)*0.18+pow(mu,10.0)*0.03;
        col+=vec3(0.65,0.78,0.95)*halo+vec3(1.15,1.25,1.42)*disc;
        gl_FragColor=vec4(col,1.0);
      }
    `
  });
  const skyDome=new THREE.Mesh(skyGeo,skyMat);
  skyDome.frustumCulled=false;
  scene.add(skyDome);

  const fogCol=bakedSky.avg;
  const terrainUniforms={
    uTime:{value:0},
    uRockMap:{value:rockAlbedoTex},
    uRockNormal:{value:rockNormalTex},
    uSkyMap:{value:skyTex},
    uLightDir:{value:MOON_DIR.clone()},
    uFogColor:{value:fogCol.clone()},
    uFogNear:{value:12.0},
    uFogFar:{value:96.0}
  };
  const terrainMat=new THREE.ShaderMaterial({
    uniforms:terrainUniforms,
    side:THREE.DoubleSide,
    vertexShader:`
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;
      void main(){
        vLocalPos=position;
        vec4 wp=modelMatrix*vec4(position,1.0);
        vWorldPos=wp.xyz;
        vWorldNormal=normalize(mat3(modelMatrix)*normal);
        gl_Position=projectionMatrix*viewMatrix*wp;
      }
    `,
    fragmentShader:`
      uniform sampler2D uRockMap;
      uniform sampler2D uRockNormal;
      uniform float uTime;
      uniform sampler2D uSkyMap;
      uniform vec3 uLightDir;

      float cHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float cNoise2(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
        return mix(mix(cHash(i),cHash(i+vec2(1.0,0.0)),f.x),mix(cHash(i+vec2(0.0,1.0)),cHash(i+vec2(1.0,1.0)),f.x),f.y);
      }
      float cloudShadowAt(vec3 wp, vec3 lDir, float t){
        vec2 sp=wp.xz+lDir.xz*((40.0-wp.y)/max(lDir.y,0.16));
        vec2 q=sp*0.022+vec2(t*0.032,t*0.065);
        float n=cNoise2(q)*0.6+cNoise2(q*2.13+vec2(1.7,9.2))*0.4;
        return smoothstep(0.46,0.74,n);
      }
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;

      vec2 eqUv(vec3 d){
        float u=atan(d.x,-d.z)/(2.0*3.14159265)+0.5;
        float v=acos(clamp(d.y,-1.0,1.0))/3.14159265;
        return vec2(u,1.0-v);
      }

      vec3 triplanarTex(sampler2D tex, vec3 p, vec3 w, float scale){
        vec3 x=texture2D(tex,p.yz*scale).rgb;
        vec3 y=texture2D(tex,p.xz*scale).rgb;
        vec3 z=texture2D(tex,p.xy*scale).rgb;
        return x*w.x+y*w.y+z*w.z;
      }
      vec3 triplanarNormal(sampler2D nMap, vec3 p, vec3 n, vec3 w, float scale){
        vec3 tx=texture2D(nMap,p.yz*scale).xyz*2.0-1.0;
        vec3 ty=texture2D(nMap,p.xz*scale).xyz*2.0-1.0;
        vec3 tz=texture2D(nMap,p.xy*scale).xyz*2.0-1.0;
        vec3 nx=vec3(0.0,tx.y,tx.x);
        vec3 ny=vec3(ty.x,0.0,ty.y);
        vec3 nz=vec3(tz.x,tz.y,0.0);
        return normalize(n+(nx*w.x+ny*w.y+nz*w.z)*0.85);
      }

      void main(){
        vec3 n=normalize(vWorldNormal);
        vec3 w=pow(abs(n),vec3(4.0));
        w/=(w.x+w.y+w.z+0.0001);

        // 3 ukuran tekstur sekaligus (dekat, sedang, jauh) agar detail & tidak berulang
        vec3 p=vLocalPos;
        vec3 rockNear=triplanarTex(uRockMap,p,w,0.28);
        vec3 rockMid =triplanarTex(uRockMap,p,w,0.08);
        vec3 rockFar =triplanarTex(uRockMap,p,w,0.02);
        vec3 rockCol =rockNear*0.42+rockMid*0.36+rockFar*0.22;

        // Triplanar normal map gabungan 3 skala
        vec3 nNear=triplanarNormal(uRockNormal,p,n,w,0.28);
        vec3 nMid =triplanarNormal(uRockNormal,p,n,w,0.08);
        vec3 nFar =triplanarNormal(uRockNormal,p,n,w,0.02);
        vec3 bumpN=normalize(nNear*0.45+nMid*0.35+nFar*0.20);

        float slope=n.y;
        float h=vWorldPos.y;

        // Base biomes
        vec3 sandCol =vec3(0.24,0.20,0.15)*(0.85+rockNear.r*0.35);
        vec3 grassCol=vec3(0.06,0.14,0.08)*(0.80+rockMid.g*0.48);
        vec3 snowCol =vec3(0.54,0.60,0.70)*(0.92+rockNear.b*0.12);

        // Blend pantai -> rumput -> tebing batu triplanar
        float sandMask =1.0-smoothstep(-0.3,0.9,h);
        float cliffMask=1.0-smoothstep(0.62,0.80,slope);
        // Salju HANYA di tempat tinggi DAN landai!
        float snowMask =smoothstep(12.5,18.0,h)*smoothstep(0.70,0.88,slope);

        vec3 albedo=mix(grassCol,sandCol,sandMask);
        albedo=mix(albedo,rockCol,cliffMask);
        albedo=mix(albedo,snowCol,snowMask);

        vec3 useN=mix(n,bumpN,max(cliffMask,0.28));
        // Tebing yang membelakangi bulan jatuh ke bayangan dingin
        float macroNdl=dot(n,uLightDir);
        float shadowMask=smoothstep(-0.20,0.26,macroNdl);
        float diff=max(dot(useN,uLightDir),0.0)*mix(0.14,1.0,shadowMask);
        vec3 viewDir=normalize(cameraPosition-vWorldPos);
        vec3 halfV=normalize(uLightDir+viewDir);
        float spec=pow(max(dot(useN,halfV),0.0),mix(20.0,64.0,snowMask))*mix(0.14,0.45,snowMask)*shadowMask;

        // Bayangan awan bergerak di gunung & tebing
        float cSh=cloudShadowAt(vWorldPos,uLightDir,uTime);
        float cLit=mix(1.0,0.28,cSh);
        // Ambient langit biru malam + cahaya bulan langsung (terkena bayangan awan)
        vec3 ambCol=vec3(0.065,0.095,0.16)*(0.6+0.4*max(n.y,0.0));
        vec3 moonCol=vec3(0.62,0.74,0.92)*diff*0.72*cLit;
        vec3 col=albedo*(ambCol+moonCol)+vec3(0.55,0.68,0.86)*spec*0.65*cLit;

        // Aerial perspective: gunung jauh menyatu dengan warna langit Rayleigh/Mie di belakangnya!
        float dist=length(cameraPosition-vWorldPos);
        float fogF=smoothstep(uFogNear,uFogFar,dist);
        vec3 viewRay=normalize(vWorldPos-cameraPosition);
        vec3 skyBehind=texture2D(uSkyMap,eqUv(vec3(viewRay.x,max(viewRay.y,0.015),viewRay.z))).rgb*2.0;
        col=mix(col,skyBehind,fogF);
        gl_FragColor=vec4(col,1.0);
      }
    `
  });

  // Water shader: dual scrolling ripple normal map, Fresnel sky reflection & shoreline foam!
  const waterUniforms={
    uTime:{value:0},
    uNormalMap:{value:waterNormalTex},
    uSkyMap:{value:skyTex},
    uLightDir:{value:MOON_DIR.clone()},
    uFogColor:{value:fogCol.clone()},
    uFogNear:{value:12.0},
    uFogFar:{value:96.0},
    uHalfW:{value:RIVER_HALF+1.6}
  };
  const waterGeo=new THREE.PlaneGeometry(RIVER_HALF*2+3.2,STRIP_Z+0.15,20,4);waterGeo.rotateX(-Math.PI/2);
  const waterMat=new THREE.ShaderMaterial({
    uniforms:waterUniforms,
    transparent:true,
    vertexShader:`
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vEdgeDist;
      uniform float uHalfW;
      void main(){
        vUv=uv;
        vec3 p=position;
        p.y+=sin(p.z*0.35+uTime*1.8)*0.04+cos(p.x*0.9-uTime*1.3)*0.025;
        vEdgeDist=abs(p.x)/uHalfW;
        vec4 wp=modelMatrix*vec4(p,1.0);
        vWorldPos=wp.xyz;
        gl_Position=projectionMatrix*viewMatrix*wp;
      }
    `,
    fragmentShader:`
      uniform float uTime;
      uniform sampler2D uNormalMap;
      uniform sampler2D uSkyMap;
      uniform vec3 uLightDir;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vEdgeDist;

      float cHashW(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float cNoise2W(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
        return mix(mix(cHashW(i),cHashW(i+vec2(1.0,0.0)),f.x),mix(cHashW(i+vec2(0.0,1.0)),cHashW(i+vec2(1.0,1.0)),f.x),f.y);
      }
      float cloudShadowWater(vec3 wp, vec3 lDir, float t){
        vec2 sp=wp.xz+lDir.xz*((40.0-wp.y)/max(lDir.y,0.16));
        vec2 q=sp*0.022+vec2(t*0.032,t*0.065);
        float n=cNoise2W(q)*0.6+cNoise2W(q*2.13+vec2(1.7,9.2))*0.4;
        return smoothstep(0.46,0.74,n);
      }

      vec2 eqUv(vec3 d){
        float u=atan(d.x,-d.z)/(2.0*3.14159265)+0.5;
        float v=acos(clamp(d.y,-1.0,1.0))/3.14159265;
        return vec2(u,1.0-v);
      }

      void main(){
        vec2 uv1=vUv*vec2(2.2,2.4)+vec2(uTime*0.025,uTime*0.18);
        vec2 uv2=vUv*vec2(3.7,4.0)+vec2(-uTime*0.032,uTime*0.12);
        vec3 n1=texture2D(uNormalMap,uv1).xyz*2.0-1.0;
        vec3 n2=texture2D(uNormalMap,uv2).xyz*2.0-1.0;
        vec3 n=normalize(vec3((n1.x+n2.x)*0.45,1.0,(n1.y+n2.y)*0.45));

        vec3 viewDir=normalize(cameraPosition-vWorldPos);
        float fresnel=pow(1.0-max(dot(n,viewDir),0.0),3.2);

        // Warna air dalam + pantulan langit malam
        vec3 deepCol=vec3(0.012,0.048,0.085);
        vec3 reflRay=reflect(-viewDir,n);
        vec3 skyCol=texture2D(uSkyMap,eqUv(vec3(reflRay.x,max(reflRay.y,0.02),reflRay.z))).rgb*2.0;
        vec3 col=mix(deepCol,skyCol,0.25+fresnel*0.65);

        // Bayangan awan bergerak di permukaan air
        float cShW=cloudShadowWater(vWorldPos,uLightDir,uTime);
        float cLitW=mix(1.0,0.32,cShW);
        col*=mix(1.0,0.68,cShW);
        // Kilau bulan di riak air (meredup saat tertutup awan)
        vec3 halfV=normalize(uLightDir+viewDir);
        float spec=pow(max(dot(n,halfV),0.0),96.0);
        col+=vec3(0.72,0.82,0.96)*spec*0.68*cLitW;

        // Buih di tepi pantai (animated foam)
        float foamNoise=texture2D(uNormalMap,vUv*vec2(3.0,3.2)+vec2(0.0,uTime*0.09)).r;
        float foamBand=smoothstep(0.68,0.94,vEdgeDist+foamNoise*0.16);
        col=mix(col,vec3(0.32,0.39,0.46),foamBand*0.58);

        float dist=length(cameraPosition-vWorldPos);
        float fogF=smoothstep(uFogNear,uFogFar,dist);
        vec3 viewRay=normalize(vWorldPos-cameraPosition);
        vec3 skyBehind=texture2D(uSkyMap,eqUv(vec3(viewRay.x,max(viewRay.y,0.015),viewRay.z))).rgb*2.0;
        col=mix(col,skyBehind,fogF);
        gl_FragColor=vec4(col,mix(0.88,0.97,foamBand));
      }
    `
  });

  // InstancedMesh pohon (batang + mahkota polos tanpa tekstur!)
  const trunkGeo=new THREE.CylinderGeometry(0.11,0.19,1.8,5);trunkGeo.translate(0,0.9,0);
  const crownGeo=new THREE.IcosahedronGeometry(0.95,0);crownGeo.scale(1.0,1.25,1.0);crownGeo.translate(0,2.35,0);
  const trunkMat=new THREE.MeshLambertMaterial({color:0x3b2a1b});
  const crownMat=new THREE.MeshLambertMaterial({color:0x193c21,flatShading:true});

  function buildTrees(group,geo){
    const pos=geo.attributes.position,nor=geo.attributes.normal;
    const candidates=[];
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),ny=nor.getY(i);
      // Pohon hanya di lereng landai di luar jalan, area rumah, sungai, dan pantai!
      if(ny>0.80&&y>0.65&&(x<FLAT_L-1.0||x>RIVER_X+RIVER_HALF+BEACH_R+0.5)){
        candidates.push([x,y,z]);
      }
    }
    if(!candidates.length)return;
    const perStrip=Math.ceil(TREE_PER_TILE/STRIP_N);
    const count=Math.min(perStrip,candidates.length*3);
    const trunks=new THREE.InstancedMesh(trunkGeo,trunkMat,count);
    const crowns=new THREE.InstancedMesh(crownGeo,crownMat,count);
    const dummy=new THREE.Object3D();
    let placed=0;
    for(let i=0;i<count;i++){
      const c=candidates[Math.floor((Math.sin(i*12.9898)*43758.5453%1+1)%1*candidates.length)];
      if(!c)continue;
      const jx=(Math.sin(i*78.233)*43758.5453)%1;
      const jz=(Math.sin(i*41.123)*24634.6345)%1;
      const sc=0.65+Math.abs(Math.sin(i*9.7))*1.05;
      dummy.position.set(c[0]+jx*1.4,c[1]-0.15,c[2]+jz*1.4);
      dummy.rotation.set(0,(i*1.7)%6.28,0);
      dummy.scale.set(sc,sc*(0.9+Math.abs(Math.cos(i*3.1))*0.35),sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed,dummy.matrix);
      crowns.setMatrixAt(placed,dummy.matrix);
      placed++;
    }
    trunks.count=crowns.count=placed;
    trunks.instanceMatrix.needsUpdate=true;
    crowns.instanceMatrix.needsUpdate=true;
    group.add(trunks,crowns);
  }

  // 10 strip x 15m mengikuti kelengkungan jalan off(z) secara akurat & seamless
  const tiles=[];
  for(let k=0;k<STRIP_N;k++){
    const g=new THREE.Group();
    const sGeo=buildStripGeo(k);
    const tm=new THREE.Mesh(sGeo,terrainMat);
    const wm=new THREE.Mesh(waterGeo,waterMat);
    wm.position.set(RIVER_X,WATER_Y,0);
    g.add(tm,wm);
    buildTrees(g,sGeo);
    g.userData.zc=12-k*STRIP_Z-STRIP_Z*0.5;
    g.matrixAutoUpdate=false;
    scene.add(g);
    tiles.push(g);
  }
  const applyStripMatrix=t=>{
    const zc=t.userData.zc;
    const zf=zc+STRIP_Z*0.5,zb=zc-STRIP_Z*0.5;
    const xf=off(zf),xb=off(zb);
    const slope=(xf-xb)/STRIP_Z;
    const xMid=(xf+xb)*0.5;
    t.matrix.set(
      1,0,slope,xMid,
      0,1,0,    0,
      0,0,1,    zc,
      0,0,0,    1
    );
    t.matrixWorldNeedsUpdate=true;
  };
  tiles.forEach(applyStripMatrix);

  return{
    moonDir:MOON_DIR,
    skyColor:bakedSky.avg,
    update(move,dt=0.016,camPos){
      waterUniforms.uTime.value+=dt;terrainUniforms.uTime.value+=dt;
      if(camPos)skyDome.position.copy(camPos);
      if(scene.fog){terrainUniforms.uFogColor.value.copy(scene.fog.color);waterUniforms.uFogColor.value.copy(scene.fog.color)}
      for(const t of tiles){
        let zc=t.userData.zc+move;
        if(zc>12+STRIP_Z*0.5)zc-=TILE_Z;
        else if(zc<12-TILE_Z+STRIP_Z*0.5)zc+=TILE_Z;
        t.userData.zc=zc;
        applyStripMatrix(t);
      }
    },
    setVisible(v){tiles.forEach(t=>t.visible=v)}
  };
}

// === glb_assets.js ===
const Assets=(()=>{
  const db={angkot:null,rumah:[],balai:null,beringin:null,warung:null,tenda:null};
  const listeners=[];
  const notify=()=>listeners.forEach(fn=>{try{fn(db)}catch(e){}});
  function load(){
    if(!window.THREE||!THREE.GLTFLoader)return;
    const loader=new THREE.GLTFLoader();
    const go=(file,cb)=>loader.load('models/'+file,g=>{
      g.scene.traverse(o=>{
        if(o.isMesh&&o.material&&!o.material.transparent){
          const mats=Array.isArray(o.material)?o.material:[o.material];
          mats.forEach(m=>{
            if(m.isMeshStandardMaterial){
              m.metalness=Math.min(m.metalness||0,0.12);
              m.roughness=Math.min(Math.max(m.roughness||0.7,0.45),0.88);
            }
          });
        }
      });
      cb(g);notify();
    },undefined,()=>{});
    go('angkot_v2.glb',g=>{db.angkot=g.scene});
    go('rumah_desa.glb',g=>{
      db.rumah=[];
      ['Rumah_1','Rumah_2','Rumah_3','Rumah_4'].forEach(n=>{
        const o=g.scene.getObjectByName(n);
        if(o){o.position.set(0,0,0);db.rumah.push(o)}
      });
    });
    go('balai_desa.glb',g=>{db.balai=g.scene.getObjectByName('Balai_Desa')||g.scene});
    go('pohon_beringin.glb',g=>{db.beringin=g.scene.getObjectByName('Pohon_Beringin')||g.scene});
    go('warung_mang_ujang.glb',g=>{db.warung=g.scene.getObjectByName('Warung_Mang_Ujang')||g.scene});
    go('tenda_hajatan.glb',g=>{db.tenda=g.scene.getObjectByName('Tenda_Hajatan')||g.scene});
  }
  return{db,onReady(fn){listeners.push(fn)},load};
})();

// === input.js ===
const DEFAULTS={volume:80,sens:8,bright:100,mode:'auto',voice:'1'};
let settings={...DEFAULTS};
try{Object.assign(settings,JSON.parse(localStorage.getItem('tt-settings')))}catch(e){}
const Input={held:{},yaw:0,pitch:0,playing:false,px:-1,py:-1};
const KEYS={KeyW:'gas',ArrowUp:'gas',KeyS:'brake',ArrowDown:'brake',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',KeyE:'interact',Space:'engine',ShiftLeft:'run',ShiftRight:'run'};
function applyMode(detected){
  const pc=settings.mode==='pc'||(settings.mode==='auto'&&(detected??matchMedia('(pointer:fine)').matches));
  document.body.classList.toggle('pc',pc);
}
addEventListener('keydown',e=>{const a=KEYS[e.code];if(!a||!Input.playing)return;e.preventDefault();if(e.repeat)return;Input.held[a]=true;applyMode(true)});
addEventListener('keyup',e=>{const a=KEYS[e.code];if(a)Input.held[a]=false});
addEventListener('blur',()=>Input.held={});
document.querySelectorAll('[data-a]').forEach(b=>{
  const set=v=>{Input.held[b.dataset.a]=v;b.classList.toggle('down',v)};
  b.addEventListener('pointerdown',e=>{b.setPointerCapture(e.pointerId);set(true)});
  ['pointerup','pointercancel','lostpointercapture'].forEach(n=>b.addEventListener(n,()=>set(false)));
});
const cv=document.getElementById('game');let drag=null;
function look(dx,dy){
  const k=settings.sens*0.0004;
  Input.yaw=Math.max(-Math.PI,Math.min(Math.PI,Input.yaw-dx*k));
  Input.pitch=Math.max(-0.7,Math.min(0.5,Input.pitch-dy*k));
}
// HP: geser layar untuk menoleh
cv.addEventListener('pointerdown',e=>{if(Input.playing&&e.pointerType!=='mouse')drag={id:e.pointerId,x:e.clientX,y:e.clientY}});
addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse'){mouseLook(e.clientX,e.clientY);return}
  if(!drag||e.pointerId!==drag.id)return;
  look((e.clientX-drag.x)*2,(e.clientY-drag.y)*2);drag.x=e.clientX;drag.y=e.clientY;
});
['pointerup','pointercancel'].forEach(n=>addEventListener(n,e=>{if(drag&&e.pointerId===drag.id)drag=null}));
// PC / mobilador: pandangan ikut posisi mouse, tanpa klik. Ujung layar = menoleh ke belakang.
function mouseLook(x,y){
  Input.px=x;Input.py=y;
  if(!Input.playing)return;
  applyMode(true);
  const nx=Math.max(-1,Math.min(1,x/innerWidth*2-1)),ny=Math.max(-1,Math.min(1,y/innerHeight*2-1));
  const curve=8/settings.sens; // sensitivitas tinggi = lebih responsif di tengah
  Input.yaw=-Math.sign(nx)*Math.PI*Math.pow(Math.abs(nx),curve);
  Input.pitch=Math.max(-0.7,Math.min(0.5,-ny*0.8));
}
function applyBrightness(){cv.style.filter=`brightness(${settings.bright}%)`}
applyBrightness();

// === scenery.js ===
function noise2(x,y){
  const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi;
  const h=(a,b)=>{const v=Math.sin(a*127.1+b*311.7)*43758.5453123;return v-Math.floor(v)};
  const u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
  const a=h(xi,yi),b=h(xi+1,yi),c=h(xi,yi+1),d=h(xi+1,yi+1);
  return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;
}
function fbm(x,y,oct=3){let s=0,a=0.5,f=1;for(let i=0;i<oct;i++){s+=a*noise2(x*f,y*f);f*=2.02;a*=0.5}return s}
function noiseTex(baseHex,amp=28,size=128,freq=12,rep=1,stretchY=1){
  const c=document.createElement('canvas');c.width=c.height=size;
  const x=c.getContext('2d'),img=x.createImageData(size,size),d=img.data;
  const r0=(baseHex>>16)&255,g0=(baseHex>>8)&255,b0=baseHex&255;
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const n=fbm(i/size*freq,j/size*freq*stretchY,3)*2-1;
    const g=n*amp+(noise2(i*0.9,j*0.9)-0.5)*amp*0.45;
    const k=(j*size+i)*4;
    d[k]=Math.max(0,Math.min(255,r0+g));
    d[k+1]=Math.max(0,Math.min(255,g0+g*0.95));
    d[k+2]=Math.max(0,Math.min(255,b0+g*0.85));
    d[k+3]=255;
  }
  x.putImageData(img,0,0);
  const t=new THREE.CanvasTexture(c);
  if(rep>1){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep,rep)}
  return t;
}
function displaceGeo(g,amt,freq,sy=1){
  const pos=g.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const n=fbm(x*freq+z*0.7+3.1,y*freq*sy+z*freq+1.7,3)*2-1;
    const len=Math.hypot(x,y,z)||1,s=1+n*amt;
    pos.setXYZ(i,x*(s),y*(s),z*(s));
  }
  g.computeVertexNormals();return g;
}
function makeMountainGeo(seed=1){
  const g=new THREE.PlaneGeometry(2,2,14,14);g.rotateX(-Math.PI/2);
  const pos=g.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i);
    const dist=Math.hypot(x,z);
    const falloff=Math.max(0,1-dist*dist*0.92);
    const ridge=fbm(x*2.2+seed*7.3,z*2.2+seed*3.7,4);
    const detail=noise2(x*6+seed,z*6-seed)*0.18;
    pos.setY(i,Math.max(0,(ridge*1.35+detail)*falloff*falloff));
  }
  g.computeVertexNormals();return g;
}
function makeRoofGeo(ridge=0.45,w=1,d=1){
  const g=new THREE.BoxGeometry(w,0.55,d,8,2,8);
  const pos=g.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    if(y>0){
      const tz=Math.abs(z)/(d/2);
      const tx=Math.max(0,(Math.abs(x)/(w/2)-ridge)/(1-ridge||0.01));
      const slope=Math.max(tz,tx);
      const bump=(fbm(x*5+1.3,z*5+2.7,2)-0.5)*0.06;
      pos.setY(i,0.28*(1-slope*1.02)+bump);
    }
  }
  g.computeVertexNormals();return g;
}
function makeUmbrellaGeo(){
  const pts=[];for(let i=0;i<=8;i++){const t=i/8;pts.push(new THREE.Vector2(Math.sin(t*1.45)*0.42,Math.cos(t*1.45)*0.18))}
  const g=new THREE.LatheGeometry(pts,10);g.computeVertexNormals();return g;
}

// Pemandangan tiap malam. Objek diputar ulang tiap 150 m dan diacak lagi supaya polanya tidak kelihatan.
function makeScenery(scene,roads,off){
  const geo={
    box:new THREE.BoxGeometry(1,1,1),
    mount0:makeMountainGeo(1),
    mount1:makeMountainGeo(4.2),
    canopy:displaceGeo(new THREE.IcosahedronGeometry(0.55,1),0.32,2.1),
    leaf:displaceGeo(new THREE.IcosahedronGeometry(0.42,1),0.4,2.6),
    rock:displaceGeo(new THREE.IcosahedronGeometry(1,1),0.36,1.8),
    roofLimas:makeRoofGeo(0.28,1.15,1.15),
    roofPelana:makeRoofGeo(0.82,1.12,1.12)
  },mats={},texCache={};
  const nTex=(c,amp,freq,rep,sy)=>texCache[c+'-'+amp+'-'+freq+'-'+rep+'-'+sy]??=noiseTex(c,amp,128,freq,rep,sy);
  const mat=(c,glow)=>mats[c+'-'+glow]??=new THREE.MeshLambertMaterial({color:0xffffff,map:nTex(c,glow?14:26,glow?8:14,1,1),emissive:glow?c:0,emissiveIntensity:glow?0.85:0});
  const put=(p,g,c,w,h,d,x,y,z,glow)=>{const m=new THREE.Mesh(geo[g],mat(c,glow));m.scale.set(w,h,d);m.position.set(x,y,z);p.add(m);return m};
  const box=(p,c,w,h,d,x,y,z,glow)=>put(p,'box',c,w,h,d,x,y,z,glow);
  const rnd=(a,b)=>a+Math.random()*(b-a);
  const bc=document.createElement('canvas');bc.width=256;bc.height=64;const bx=bc.getContext('2d');
  bx.fillStyle='#1f4d36';bx.fillRect(0,0,256,64);bx.strokeStyle='#e8d27a';bx.lineWidth=4;bx.strokeRect(4,4,248,56);
  bx.fillStyle='#fff6d6';bx.font='bold 28px sans-serif';bx.textAlign='center';bx.fillText('BALAI DESA',128,42);
  const balaiMat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(bc)});
  const water=new THREE.Mesh(new THREE.PlaneGeometry(400,400),new THREE.MeshLambertMaterial({color:0x1d4a66,emissive:0x0a1c28}));
  water.rotation.x=-Math.PI/2;water.position.y=-7;scene.add(water);
  const parts=roads.map(m=>{
    const p={left:box(m,0x0d1a10,1,0.02,1,0,0,0),right:box(m,0x0d1a10,1,0.02,1,0,0,0),shoulder:[],rail:[],cliff:null};
    // skala induk 1 satuan, jadi ukuran anak = ukuran asli
    for(const[g,s]of[[p.left,-1],[p.right,1]]){g.scale.set(30,0.02,5.3);g.position.set(s*20,0,0)}
    for(const s of[-1,1]){p.shoulder.push(box(m,0x3a2f22,1,0.06,5.3,s*4.45,0.04,0));p.shoulder.push(box(m,0x050607,0.4,0.05,5.3,s*5.15,0.03,0))}
    p.rail=[box(m,0x8a9096,0.12,0.18,5.3,4.9,0.75,0),box(m,0x8a9096,0.12,0.9,0.12,4.9,0.45,0),box(m,0x8a9096,0.12,0.18,5.3,-4.9,0.75,0)];
    p.cliff=box(m,0x241c14,0.8,7,5.3,5.6,-3.5,0);
    return p;
  });
  const make={
    pohon(g,c){const h=rnd(2.8,5.6);box(g,0x2b1e12,0.28,h*0.72,0.28,0,h*0.36,0);for(let i=0;i<3;i++){const m=put(g,'canopy',c,rnd(1.6,2.6),rnd(1.3,2.2),rnd(1.6,2.5),rnd(-0.45,0.45),h*0.72+i*0.55,rnd(-0.45,0.45));m.rotation.set(rnd(-0.3,0.3),rnd(0,6.28),rnd(-0.3,0.3))}},
    lampu(g){const on=Math.random()>0.35;box(g,0x2a2f33,0.14,4,0.14,0,2,0);box(g,on?0xffd27a:0x333333,0.35,0.2,0.35,0,4,0,on)},
    rumah(g){if(Assets.db.rumah.length){const c=Assets.db.rumah[Math.random()*Assets.db.rumah.length|0].clone();const s=rnd(0.92,1.08);c.scale.set(s,s,s);c.rotation.y=Math.PI/2;g.add(c);return}const w=rnd(3,4.5),c=[0x3a2e25,0x2f3a3a,0x3d3530][Math.random()*3|0],rf=Math.random()>0.4?'roofPelana':'roofLimas';box(g,c,w,2.4,4,0,1.2,0);put(g,rf,0x582418,w*1.04,2.2,4.1,0,2.85,0);box(g,0xffcc66,w+0.05,0.6,0.8,0,1.4,0.6,Math.random()>0.5);box(g,0x5a4a30,0.1,0.7,5,w*0.75,0.35,0)},
    kios(g){const c=[0x224a7a,0x7a2a22,0x2a6a3a,0x8a6a1a][Math.random()*4|0];box(g,0x5a4028,2.4,1,3,0,0.5,0);box(g,c,3,0.15,3.6,0,2.3,0);for(const z of[-1.6,1.6])box(g,0x333333,0.1,2.3,0.1,1.2,1.15,z);for(let i=0;i<4;i++)box(g,[0xc0392b,0x3fae4a,0xd68a1c][i%3],0.45,0.35,0.45,rnd(-0.7,0.7),1.18,-1+i*0.6);box(g,0xffc070,0.2,0.2,0.2,0.6,2.1,0,true)},
    nisan(g){for(let i=0;i<4;i++){const x=rnd(-2,2),z=rnd(-3,3),h=rnd(0.5,1);box(g,0x6a7274,0.45,h,0.14,x,h/2,z).rotation.z=rnd(-0.2,0.2);box(g,0x241c14,0.6,0.1,1.2,x,0.05,z+0.7)}box(g,0x3a3f40,0.2,0.8,6,3,0.4,0)},
    kamboja(g){box(g,0x4a4038,0.3,2.4,0.3,0,1.2,0);for(let i=0;i<5;i++)box(g,0x4a4038,0.12,1.4,0.12,rnd(-0.6,0.6),rnd(2,3),rnd(-0.6,0.6)).rotation.set(rnd(-0.8,0.8),0,rnd(-0.8,0.8))},
    tiang(g){box(g,0x353c42,0.35,12,0.35,0,0,0);box(g,0x353c42,0.2,0.2,4,0,5.8,0)},
    gunung(g){const h=rnd(14,28),rx=rnd(12,18),rz=rnd(12,18),m=put(g,Math.random()>0.5?'mount0':'mount1',0x14221e,rx,h,rz,0,-0.8,0);m.rotation.y=rnd(0,Math.PI*2)},
    batu(g){const r=rnd(0.4,1.4);put(g,'rock',0x3a3f3c,r,r*0.8,r,0,r*0.4,0)},
    gang(g){for(const z of[-1.4,1.4])box(g,0x6a5a48,0.4,3,0.4,0,1.5,z);box(g,0xb08a20,0.2,0.6,3.2,0,3.1,0);box(g,0x17130f,6,0.05,2.4,-3,0.03,0);box(g,0x2f2a26,3,2.2,0.3,-3,1.1,-1.8)},
    tenda(g){if(Assets.db.tenda){const c=Assets.db.tenda.clone();c.rotation.y=Math.PI/2;g.add(c);return}const tc=[0x1d4ed8,0x8f1d1d,0x1e6b4f][Math.random()*3|0],lit=Math.random()>0.2;
      box(g,tc,4.6,0.16,5.8,0,2.7,0);box(g,0xd8cfb4,4.7,0.32,5.9,0,2.52,0);
      for(const x of[-2.1,2.1])for(const z of[-2.7,2.7])box(g,0x9aa0a6,0.08,2.7,0.08,x,1.35,z);
      for(const z of[-1.6,0,1.6])box(g,lit?0xffe082:0x3a3a3a,0.18,0.18,0.18,0.8,2.42,z,lit);
      box(g,0xded8c8,0.8,0.75,3.2,-1.1,0.38,0);
      for(let i=0;i<5;i++)for(const x of[0.1,1.1])box(g,0x9b1c1c,0.42,0.48,0.42,x,0.24,-1.8+i*0.9);
      box(g,0xc9b458,0.08,3.6,0.08,2.35,1.8,2.8);box(g,0xe6d98a,0.35,0.6,0.08,2.5,3.2,2.8,false)},
    balai(g){if(Assets.db.balai){const c=Assets.db.balai.clone();c.rotation.y=Math.PI/2;g.add(c);return}box(g,0x9f998a,5.6,3.2,6.4,0,1.6,0);put(g,'roofLimas',0x632518,5.9,3.2,6.6,0,3.85,0);
      box(g,0x3a3f42,1.4,0.18,6.6,2.6,0.09,0);
      for(const z of[-2.1,0,2.1])box(g,0xc8c2b4,0.26,2.7,0.26,3.0,1.45,z);
      box(g,0x6e4a2e,0.12,2.1,1.3,2.82,1.15,0);
      box(g,0x2a2f33,0.08,5.2,0.08,3.6,2.6,-2.7);
      box(g,0xb91c1c,0.04,0.45,0.9,3.6,4.9,-2.25);box(g,0xeeeeee,0.04,0.45,0.9,3.6,4.45,-2.25);
      const board=new THREE.Mesh(new THREE.PlaneGeometry(2.8,0.68),balaiMat);board.position.set(3.16,2.85,0);board.rotation.y=Math.PI/2;g.add(board)},
    ruko(g){const wc=[0x4d4a44,0x434c50,0x52463d][Math.random()*3|0],lit=Math.random()>0.35;
      box(g,wc,3.6,3.3,4.2,0,1.65,0);box(g,0x353b40,3.8,0.18,4.6,0,3.35,0);
      box(g,0x2f353b,0.12,2.1,2.8,1.82,1.05,0);
      box(g,[0x1d4e7a,0x246b42,0x7a3420][Math.random()*3|0],1.4,0.1,4.4,2.3,2.45,0);
      box(g,lit?0xdff2ff:0x333333,0.12,0.08,1.6,2.1,2.32,0,lit)},
    bambu(g){for(let i=0;i<6;i++){const x=rnd(-0.9,0.9),z=rnd(-0.9,0.9),h=rnd(4,7);const b=box(g,0x2f4725,0.11,h,0.11,x,h/2,z);b.rotation.set(rnd(-0.18,0.18),0,rnd(-0.18,0.18));put(g,'leaf',0x1d3b22,rnd(0.9,1.3),rnd(0.9,1.4),rnd(0.9,1.3),x,h+0.2,z)}}
  };
  // [jenis, jumlah per 150 m, sisi (-1 kiri, 1 kanan, 0 dua sisi), jarak min, jarak max]
  const themes={
    kampung:{bg:0x07101a,hemi:0x6f88aa,ground:0x0d1a10,tree:0x123020,list:[['rumah',10,0,9,11],['pohon',26,0,6,17],['lampu',6,0,5.6,5.8]]},
    pasar:{bg:0x18100a,hemi:0xaa8a60,ground:0x1c140e,tree:0x4a2a18,list:[['kios',18,0,7,8],['rumah',6,0,12,15],['lampu',9,0,5.6,5.8]]},
    kuburan:{bg:0x101618,hemi:0x556666,ground:0x12180f,tree:0x202824,list:[['nisan',16,0,8,11],['kamboja',14,0,6,13],['pohon',8,0,14,18],['lampu',3,0,5.6,5.8]]},
    jembatan:{bg:0x09121e,hemi:0x4f789a,list:[['tiang',14,0,5.4,5.4],['lampu',6,0,5.2,5.2]]},
    gunung:{bg:0x0a1420,hemi:0x6a86a8,ground:0x0f1a12,list:[['gunung',9,-1,24,34],['batu',14,-1,5.8,7],['pohon',16,-1,11,18],['rumah',3,-1,9,10],['kios',4,-1,7.5,8.5],['gang',3,-1,6.5,6.5],['lampu',5,-1,5.6,5.8]]},
    desa:{bg:0x0b1118,hemi:0x76859a,ground:0x111a10,tree:0x172b1a,list:[['tenda',4,0,8.5,10],['balai',2,0,11,13],['ruko',6,0,8,9.5],['rumah',7,0,10,13],['gang',3,0,6.5,6.8],['bambu',14,0,7,14],['pohon',10,0,11,18],['lampu',7,0,5.6,5.8]]}
  };
  let items=[],sign=null,signX=0;
  const scatter=it=>{it.x=it.side*rnd(it.min,it.max);it.g.rotation.y=it.side>0&&(it.type==='gang'||it.type==='balai'||it.type==='ruko'||it.type==='tenda'||it.type==='rumah')?Math.PI:rnd(-0.08,0.08)};
  return{
    set(name,hemi){
      const t=themes[name];
      items.forEach(i=>scene.remove(i.g));items=[];
      scene.background.setHex(t.bg);scene.fog.color.setHex(t.bg);hemi.color.setHex(t.hemi);
      const bridge=name==='jembatan',hill=name==='gunung';
      water.visible=false;
      parts.forEach(p=>{
        p.left.visible=false;p.right.visible=false;
        if(!bridge)p.left.material=p.right.material=mat(t.ground);
        p.shoulder.forEach(s=>s.visible=!bridge);
        const broken=Math.random()<0.2;
        p.rail[0].visible=bridge||hill&&!broken;p.rail[1].visible=bridge||hill;p.rail[2].visible=bridge;p.cliff.visible=hill;
      });
      for(const[type,n,side,min,max]of t.list)for(let i=0;i<n;i++){
        const g=new THREE.Group(),it={g,type,min,max,side:side||(i%2?1:-1)};
        make[type](g,t.tree??0x111c1a);scatter(it);
        g.position.z=10-(i+rnd(0.1,0.9))*150/n;scene.add(g);items.push(it);
      }
      this.update(0);
    },
    turnSign(d){
      this.clearSign();sign=new THREE.Group();
      const c=document.createElement('canvas');c.width=256;c.height=128;const x=c.getContext('2d');
      x.fillStyle='#f2b900';x.fillRect(0,0,256,128);x.fillStyle='#111';x.font='bold 44px sans-serif';x.textAlign='center';x.fillText('TIKUNGAN',128,52);x.fillText('MAUT',128,104);
      const board=new THREE.Mesh(new THREE.PlaneGeometry(1.8,0.9),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c)}));board.position.y=2.2;sign.add(board);
      box(sign,0xcccccc,0.12,1.8,0.12,0,0.9,-0.05);
      box(sign,0x3a2616,0.7,0.7,7,-0.2,0.4,-5).rotation.y=0.35;
      signX=-4.9;sign.position.z=-d;scene.add(sign);
    },
    clearSign(){if(sign)scene.remove(sign);sign=null},
    update(move){
      for(const it of items){
        let z=it.g.position.z+move;
        if(z>12){z-=150;scatter(it)}else if(z<-138)z+=150;
        it.g.position.z=z;it.g.position.x=it.x+off(z);
      }
      if(sign){sign.position.z+=move;sign.position.x=signX+off(sign.position.z);if(sign.position.z>25)this.clearSign()}
    }
  };
}

// === scene.js ===
const World=(()=>{
  if(!window.THREE)return null;
  const r=new THREE.WebGLRenderer({canvas:cv,antialias:true});
  r.setPixelRatio(Math.min(devicePixelRatio,1.5));
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x07101a);scene.fog=new THREE.Fog(0x07101a,10,92);
  const cam=new THREE.PerspectiveCamera(70,1,0.1,260);cam.rotation.order='YXZ';
  const car=new THREE.Group();const hemi=new THREE.HemisphereLight(0x708eb8,0x252d3a,0.88);const moon=new THREE.DirectionalLight(0x96b4de,0.68);moon.position.set(7,10,-59);const amb=new THREE.AmbientLight(0x253245,0.42);scene.add(car,hemi,moon,amb);car.add(cam);cam.position.set(0.45,1.55,0);
  const unitBox=new THREE.BoxGeometry(1,1,1),boxMats={},scCanopy=displaceGeo(new THREE.IcosahedronGeometry(1,1),0.3,1.9),umbGeo=makeUmbrellaGeo();
  const box=(w,h,d,c,x,y,z,p=scene)=>{const m=new THREE.Mesh(unitBox,boxMats[c]??=new THREE.MeshLambertMaterial({color:0xffffff,map:noiseTex(c,22,128,12,1,1)}));m.scale.set(w,h,d);m.position.set(x,y,z);p.add(m);return m};
  const moving=[],K=-0.006,dz=s=>turn===null?0:Math.max(0,s-turn),B=s=>{const u=dz(s);return u<50?K*u*u:K*(2500+100*(u-50))},B1=s=>2*K*Math.min(dz(s),50),B2=s=>dz(s)>0&&dz(s)<50?2*K:0,
    C=s=>9*Math.sin(s/40)+3*Math.sin(s/17)+B(s),C1=s=>0.225*Math.cos(s/40)+3/17*Math.cos(s/17)+B1(s),C2=s=>-9/1600*Math.sin(s/40)-3/289*Math.sin(s/17)+B2(s);
  let turn=null;
  let travel=0;const off=z=>C(travel-z)-C(travel)+C1(travel)*z;
  const roads=[];for(let i=0;i<30;i++){const g=new THREE.Group();g.position.set(0,-0.05,-i*5);box(8,0.1,5.3,0x1b1e22,0,0,0,g);scene.add(g);roads.push(g);moving.push(g)}
  for(let i=0;i<30;i++){
    const z=-i*5;
    moving.push(box(0.15,0.02,2,0xd8d8c0,0,0.02,z));
    for(const s of[-1,1]){
      moving.push(box(0.15,0.8,0.15,0xcfcfcf,s*4.1,0.4,z));
    }
  }
  const scenery=makeScenery(scene,roads,off);
  const procWorld=makeProceduralWorld(scene,off);
  moving.forEach(m=>m.userData.x=m.position.x);
  // kabin angkot (fallback prosedural + otomatis diganti angkot_v2.glb begitu selesai dimuat)
  const fallbackCab=new THREE.Group();car.add(fallbackCab);
  box(2.2,0.35,0.5,0x14181c,0,1.0,-0.95,fallbackCab);
  box(2.4,0.12,1.6,0xc99700,0,2.15,-0.2,fallbackCab);
  for(const x of[-1.1,1.1])for(const z of[-1,0.6,2.2])box(0.08,1.3,0.08,0xc99700,x,1.55,z,fallbackCab);
  for(const x of[-1.1,1.1])box(0.1,0.9,3.4,0xc99700,x,0.5,0.6,fallbackCab);
  for(const x of[-0.75,0.75])box(0.5,0.3,2.2,0x5a1f1f,x,0.65,1.5,fallbackCab);
  const dash=box(0.09,0.03,0.02,0x3dff7a,0.1,1.17,-0.69,fallbackCab);dash.material=dash.material.clone();dash.material.emissive.set(0x1f8040);
  box(0.28,0.14,0.03,0x8899aa,0.15,1.85,-0.85,fallbackCab);
  const wheel=new THREE.Mesh(new THREE.TorusGeometry(0.22,0.035,8,24),new THREE.MeshLambertMaterial({color:0x333a40}));
  wheel.position.set(0.45,1.15,-0.65);wheel.rotation.x=-0.5;fallbackCab.add(wheel);
  let glbCab=null,glbSetir=null,glbDoorPen=null,glbDoorSup=null,glbWheels=[];
  let doorTarget=0,doorCur=0;
  function attachAngkotGLB(){
    if(glbCab||!Assets.db.angkot)return;
    glbCab=Assets.db.angkot.clone();
    glbCab.scale.set(1.12,1.12,1.12);
    glbCab.position.set(0,0,0.45);
    glbSetir=glbCab.getObjectByName('Setir');
    glbDoorPen=glbCab.getObjectByName('Pintu_Penumpang');
    glbDoorSup=glbCab.getObjectByName('Pintu_Supir');
    glbWheels=['Roda_Depan_Kiri','Roda_Depan_Kanan','Roda_Belakang_Kiri','Roda_Belakang_Kanan'].map(n=>glbCab.getObjectByName(n)).filter(Boolean);
    glbWheels.forEach((rw,i)=>{if(i<2)rw.rotation.order='YXZ'});
    fallbackCab.visible=false;
    car.add(glbCab);
    camBaseX=0.43;camBaseY=1.56;camBaseZ=-0.52;cam.position.set(camBaseX,camBaseY,camBaseZ);
    if(glbSetir){const wp=new THREE.Vector3();glbSetir.getWorldPosition(wp);car.worldToLocal(wp);driverHands.position.set(wp.x,wp.y,wp.z+0.02);driverHands.rotation.x=glbSetir.rotation.x+0.12;}
  }
  Assets.onReady(attachAngkotGLB);
  const lamp=new THREE.SpotLight(0xfff0c0,1.6,45,0.55,0.5);lamp.position.set(0,1,-1.5);lamp.target.position.set(0,0,-18);car.add(lamp,lamp.target);
  let van=null,parkX=0,walked=0;let speed=0,prevSpeed=0,target=null,garage=null,rider=null;
  let targetArrow=null,targetRing=null,targetArrowBaseY=2.8;
  let steerAngle=0,carYaw=0,carRoll=0,latVel=0;
  let camLagYaw=0,camLagRoll=0,camLagX=0,camLagZ=0,camLagPitch=0,camPrevCarYaw=0,camPrevCarX=-1.8;
  function makeDropArrow(colorHex,baseY){
    const g=new THREE.Group();
    g.position.set(0,baseY,0);
    const matArrow=new THREE.MeshStandardMaterial({color:colorHex,emissive:colorHex,emissiveIntensity:1.15,roughness:0.25,metalness:0.15});
    const shaft=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.14,0.88,12),matArrow);
    shaft.position.y=0.72;
    const head=new THREE.Mesh(new THREE.ConeGeometry(0.46,0.82,16),matArrow);
    head.rotation.x=Math.PI;
    head.position.y=0;
    const glow=new THREE.PointLight(colorHex,1.35,9);
    glow.position.y=0.15;
    g.add(shaft,head,glow);
    const ringMat=new THREE.MeshBasicMaterial({color:colorHex,transparent:true,opacity:0.78,side:THREE.DoubleSide,depthWrite:false});
    const ring=new THREE.Mesh(new THREE.RingGeometry(0.95,1.32,32),ringMat);
    ring.rotation.x=-Math.PI/2;
    ring.position.y=0.06;
    return{arrow:g,ring};
  }
  // NPC 3D artikulasi penuh (kepala, rambut/hijab/peci, leher, badan, lengan+tangan, kaki+sepatu)
  const skinMat=new THREE.MeshStandardMaterial({color:0xc69470,roughness:0.78,metalness:0.0});
  const hairMat=new THREE.MeshStandardMaterial({color:0x171412,roughness:0.9,metalness:0.0});
  const shoeMat=new THREE.MeshStandardMaterial({color:0x1a1816,roughness:0.85,metalness:0.05});
  const eyeWhiteMat=new THREE.MeshBasicMaterial({color:0xd8dce0});
  const eyePupilMat=new THREE.MeshBasicMaterial({color:0x0a0a0c});
  function person(c){
    const g=new THREE.Group();
    const cloth=new THREE.MeshStandardMaterial({color:c,roughness:0.86,metalness:0.0});
    const pants=new THREE.MeshStandardMaterial({color:0x1f242c,roughness:0.9,metalness:0.0});
    const torso=new THREE.Group();torso.position.y=0.92;g.add(torso);
    const chest=new THREE.Mesh(new THREE.CylinderGeometry(0.21,0.17,0.52,10),cloth);chest.position.y=0.22;chest.scale.set(1.12,1,0.72);torso.add(chest);
    const hip=new THREE.Mesh(new THREE.CylinderGeometry(0.17,0.19,0.18,10),pants);hip.position.y=-0.06;hip.scale.set(1.08,1,0.75);torso.add(hip);
    // Leher + kepala + mata + rambut
    const head=new THREE.Group();head.position.y=0.52;torso.add(head);
    const neck=new THREE.Mesh(new THREE.CylinderGeometry(0.065,0.075,0.12,8),skinMat);neck.position.y=0.04;head.add(neck);
    const skull=new THREE.Mesh(new THREE.SphereGeometry(0.155,12,10),skinMat);skull.scale.set(0.92,1.08,0.98);skull.position.y=0.19;head.add(skull);
    const hair=new THREE.Mesh(new THREE.SphereGeometry(0.162,12,9,0,Math.PI*2,0,Math.PI*0.62),hairMat);hair.position.set(0,0.215,-0.015);head.add(hair);
    for(const s of[-1,1]){
      const ew=new THREE.Mesh(new THREE.SphereGeometry(0.022,6,6),eyeWhiteMat);ew.position.set(s*0.052,0.205,0.132);head.add(ew);
      const ep=new THREE.Mesh(new THREE.SphereGeometry(0.011,5,5),eyePupilMat);ep.position.set(s*0.052,0.205,0.150);head.add(ep);
    }
    // Lengan kiri & kanan (pivot bahu)
    const mkArm=s=>{
      const p=new THREE.Group();p.position.set(s*0.255,0.41,0);
      const up=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.048,0.28,8),cloth);up.position.y=-0.14;p.add(up);
      const lo=new THREE.Mesh(new THREE.CylinderGeometry(0.046,0.040,0.25,8),skinMat);lo.position.y=-0.38;p.add(lo);
      const hn=new THREE.Mesh(new THREE.SphereGeometry(0.046,8,6),skinMat);hn.scale.set(0.85,1.15,0.65);hn.position.y=-0.52;p.add(hn);
      torso.add(p);return p;
    };
    // Kaki kiri & kanan (pivot pinggul)
    const mkLeg=s=>{
      const p=new THREE.Group();p.position.set(s*0.105,0.82,0);
      const th=new THREE.Mesh(new THREE.CylinderGeometry(0.078,0.064,0.42,8),pants);th.position.y=-0.21;p.add(th);
      const sh=new THREE.Mesh(new THREE.CylinderGeometry(0.060,0.048,0.36,8),pants);sh.position.y=-0.58;p.add(sh);
      const ft=new THREE.Mesh(new THREE.BoxGeometry(0.11,0.075,0.22),shoeMat);ft.position.set(0,-0.78,0.055);p.add(ft);
      g.add(p);return p;
    };
    g.userData.rig={torso,head,lArm:mkArm(-1),rArm:mkArm(1),lLeg:mkLeg(-1),rLeg:mkLeg(1),phase:Math.random()*6.28};
    return g;
  }
  function animateNpc(obj,t,mode='idle'){
    if(!obj)return;
    const rg=obj.userData&&obj.userData.rig;
    if(rg){
      const ph=t+rg.phase;
      // Nafas halus
      rg.torso.position.y=0.92+Math.sin(ph*2.1)*0.014;
      rg.head.rotation.y=Math.sin(ph*0.9)*0.12;
      if(mode==='walk'){
        const w=Math.sin(ph*7.2)*0.48;
        rg.lLeg.rotation.x=w;rg.rLeg.rotation.x=-w;
        rg.lArm.rotation.x=-w*0.85;rg.rArm.rotation.x=w*0.85;
        rg.rArm.rotation.z=0.06;rg.lArm.rotation.z=-0.06;
        rg.torso.position.y=0.92+Math.abs(Math.sin(ph*7.2))*0.035;
      }else if(mode==='wave'){
        rg.lLeg.rotation.x=rg.rLeg.rotation.x=0;
        rg.lArm.rotation.x=0.08;rg.lArm.rotation.z=-0.10;
        rg.rArm.rotation.x=-2.25;rg.rArm.rotation.z=0.35+Math.sin(ph*6.5)*0.28;
      }else if(mode==='sit'){
        rg.lLeg.rotation.x=-1.45;rg.rLeg.rotation.x=-1.45;
        rg.lArm.rotation.x=-0.55;rg.rArm.rotation.x=-0.55;
        rg.torso.position.y=0.62+Math.sin(ph*1.8)*0.012;
      }else{
        rg.lLeg.rotation.x=rg.rLeg.rotation.x=0;
        rg.lArm.rotation.x=Math.sin(ph*1.6)*0.04;rg.rArm.rotation.x=-Math.sin(ph*1.6)*0.04;
        rg.lArm.rotation.z=-0.07;rg.rArm.rotation.z=0.07;
      }
    }
    if(obj.children)for(const ch of obj.children)if(ch.userData&&ch.userData.rig)animateNpc(ch,t,mode);
  }

  // Tangan pengemudi 3D memegang setir (ikut muter saat belok kiri/kanan!)
  const driverHands=new THREE.Group();
  const sleeveMat=new THREE.MeshStandardMaterial({color:0x2b3440,roughness:0.88,metalness:0.0});
  for(const s of[-1,1]){
    const arm=new THREE.Group();
    const palm=new THREE.Mesh(new THREE.SphereGeometry(0.048,8,8),skinMat);palm.scale.set(0.9,1.0,0.68);
    palm.position.set(s*0.185,0.03,0.01);arm.add(palm);
    for(let fi=0;fi<3;fi++){
      const fg=new THREE.Mesh(new THREE.CylinderGeometry(0.011,0.009,0.055,6),skinMat);
      fg.position.set(s*0.185,0.03+(fi-1)*0.022,-0.025);fg.rotation.x=1.2;arm.add(fg);
    }
    const fore=new THREE.Mesh(new THREE.CylinderGeometry(0.038,0.046,0.34,8),skinMat);
    fore.position.set(s*0.23,-0.09,0.14);fore.rotation.set(1.08,0,s*0.25);arm.add(fore);
    const slv=new THREE.Mesh(new THREE.CylinderGeometry(0.050,0.058,0.28,8),sleeveMat);
    slv.position.set(s*0.28,-0.21,0.30);slv.rotation.set(1.08,0,s*0.25);arm.add(slv);
    driverHands.add(arm);
  }
  driverHands.position.set(0.42,1.18,-0.88);
  driverHands.rotation.x=-0.52;
  car.add(driverHands);

  // Entitas jumpscare 3D asli berdetail tinggi + animasi penuh (bukan gambar 2D statis!)
  const jsGroup=new THREE.Group();jsGroup.visible=false;cam.add(jsGroup);
  const jsSkin=new THREE.MeshStandardMaterial({color:0x9ea89e,roughness:0.72,metalness:0.05,emissive:0x220406,emissiveIntensity:0.45});
  const jsBlood=new THREE.MeshStandardMaterial({color:0x6e060a,roughness:0.22,metalness:0.15,emissive:0x380204,emissiveIntensity:0.6});
  const jsHair=new THREE.MeshStandardMaterial({color:0x040406,roughness:0.96});
  const jsHead=new THREE.Group();jsGroup.add(jsHead);
  const jsFace=new THREE.Mesh(new THREE.SphereGeometry(0.28,22,18),jsSkin);jsFace.scale.set(0.84,1.24,0.88);jsHead.add(jsFace);
  // Tulang pipi & rahang cekung
  for(const s of[-1,1]){
    const cheek=new THREE.Mesh(new THREE.SphereGeometry(0.11,12,10),jsSkin);cheek.scale.set(0.85,0.65,0.6);cheek.position.set(s*0.14,-0.04,0.18);jsHead.add(cheek);
    const sock=new THREE.Mesh(new THREE.SphereGeometry(0.082,12,10),new THREE.MeshBasicMaterial({color:0x020001}));sock.position.set(s*0.102,0.075,0.195);jsHead.add(sock);
    const glow=new THREE.Mesh(new THREE.SphereGeometry(0.022,10,8),new THREE.MeshBasicMaterial({color:0xffece0}));glow.position.set(s*0.102,0.075,0.268);jsHead.add(glow);
    // Tetes darah dari mata
    const tear=new THREE.Mesh(new THREE.CylinderGeometry(0.014,0.006,0.26,8),jsBlood);tear.position.set(s*0.105,-0.06,0.238);tear.rotation.x=0.14;jsHead.add(tear);
  }
  const jsClaws=[];
  const jsHairLocks=[];
  for(const s of[-1,1]){
    for(let h=0;h<3;h++){
      const lock=new THREE.Mesh(new THREE.CylinderGeometry(0.055+h*0.01,0.095,0.92+h*0.12,8),jsHair);
      lock.position.set(s*(0.19+h*0.055),-0.08-h*0.06,0.04-h*0.04);lock.rotation.z=s*(0.10+h*0.08);
      jsHead.add(lock);jsHairLocks.push({m:lock,s,h});
    }
    const claw=new THREE.Group();claw.position.set(s*0.38,-0.22,0.24);
    const cp=new THREE.Mesh(new THREE.SphereGeometry(0.08,10,8),jsSkin);cp.scale.set(0.88,1.18,0.48);claw.add(cp);
    for(let fi=0;fi<5;fi++){
      const fg=new THREE.Mesh(new THREE.CylinderGeometry(0.013,0.007,0.19,7),fi%2?jsBlood:jsSkin);
      fg.position.set((fi-2)*0.032,0.10,0.035);fg.rotation.x=0.38;claw.add(fg);
    }
    claw.rotation.set(-0.22,s*0.32,s*-0.24);jsGroup.add(claw);jsClaws.push({g:claw,s});
  }
  const jsTopHair=new THREE.Mesh(new THREE.SphereGeometry(0.305,16,12,0,Math.PI*2,0,Math.PI*0.6),jsHair);jsTopHair.position.set(0,0.065,-0.02);jsHead.add(jsTopHair);
  const jsJaw=new THREE.Mesh(new THREE.CylinderGeometry(0.115,0.075,0.25,12),new THREE.MeshBasicMaterial({color:0x0a0002}));jsJaw.position.set(0,-0.17,0.19);jsHead.add(jsJaw);
  const jsMouthBlood=new THREE.Mesh(new THREE.SphereGeometry(0.09,10,8),jsBlood);jsMouthBlood.scale.set(1.25,0.55,0.45);jsMouthBlood.position.set(0,-0.24,0.22);jsHead.add(jsMouthBlood);
  for(let ti=-4;ti<=4;ti++){
    const th=new THREE.Mesh(new THREE.ConeGeometry(0.015,0.062,5),new THREE.MeshBasicMaterial({color:0xdcd2b4}));
    th.position.set(ti*0.024,-0.092,0.248);th.rotation.x=Math.PI;jsHead.add(th);
    const bl=new THREE.Mesh(new THREE.ConeGeometry(0.013,0.05,5),new THREE.MeshBasicMaterial({color:0xd4cbb0}));
    bl.position.set(ti*0.022,-0.23,0.245);jsHead.add(bl);
  }
  // Varian Kaki 3D pucat berdarah menggantung dari atas kaca
  const jsFeet=new THREE.Group();jsFeet.visible=false;cam.add(jsFeet);
  for(const s of[-1,1]){
    const leg=new THREE.Mesh(new THREE.CylinderGeometry(0.085,0.068,0.85,12),jsSkin);leg.position.set(s*0.18,0.38,-1.05);jsFeet.add(leg);
    const foot=new THREE.Mesh(new THREE.SphereGeometry(0.095,12,10),jsSkin);foot.scale.set(0.85,0.55,1.65);foot.position.set(s*0.18,-0.02,-0.98);jsFeet.add(foot);
    const bstain=new THREE.Mesh(new THREE.SphereGeometry(0.088,10,8),jsBlood);bstain.scale.set(1.0,0.45,1.0);bstain.position.set(s*0.18,0.14,-0.99);jsFeet.add(bstain);
  }
  // Varian Tangan 3D menjangkau dari kolong kursi ke lensa kamera
  const jsGrab=new THREE.Group();jsGrab.visible=false;cam.add(jsGrab);
  for(const s of[-1,1]){
    const arm=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.075,0.85,10),jsSkin);arm.position.set(s*0.26,-0.32,-0.82);arm.rotation.set(0.85,0,s*-0.22);jsGrab.add(arm);
    const palm=new THREE.Mesh(new THREE.SphereGeometry(0.095,10,8),jsSkin);palm.scale.set(0.95,1.15,0.45);palm.position.set(s*0.16,-0.04,-0.55);jsGrab.add(palm);
    for(let fi=0;fi<5;fi++){
      const fg=new THREE.Mesh(new THREE.CylinderGeometry(0.015,0.008,0.22,6),fi===2||fi===4?jsBlood:jsSkin);
      fg.position.set(s*0.16+(fi-2)*0.036,0.10,-0.52);fg.rotation.x=0.45;jsGrab.add(fg);
    }
  }
  const jsLight=new THREE.PointLight(0xff1e18,0,8);jsLight.position.set(0,0.10,-0.22);cam.add(jsLight);
  let jsTimer=0,jsDur=0,jsKind='';
  function triggerJs3D(kind,dur=1.75){
    jsKind=kind;jsDur=dur;jsTimer=dur;
    jsGroup.visible=(kind==='muka');
    jsFeet.visible=(kind==='kaki');
    jsGrab.visible=(kind==='tangan');
    jsGroup.position.set(0,-0.02,-2.6);
    jsFeet.position.set(0,0.72,-0.15);
    jsGrab.position.set(0,-0.58,-0.25);
    jsLight.intensity=8.0;shakeAmt=Math.max(shakeAmt,3.2);
  }
  const drops=new Float32Array(900);for(let i=0;i<900;i+=3){drops[i]=Math.random()*16-8;drops[i+1]=Math.random()*6;drops[i+2]=-Math.random()*20-1}
  const dg=new THREE.BufferGeometry();dg.setAttribute('position',new THREE.BufferAttribute(drops,3));
  const rain=new THREE.Points(dg,new THREE.PointsMaterial({color:0x8fb4d0,size:0.05}));rain.visible=false;car.add(rain);
  const wipers=[-0.55,0.55].map(x=>{const p=new THREE.Group();p.position.set(x,1.2,-1.15);box(0.02,0.55,0.02,0x222222,0,0.28,0,p);p.visible=false;car.add(p);return p});
  let clock=0,camBaseX=0.45,camBaseY=1.55,camBaseZ=0;const camWorldTmp=new THREE.Vector3();
  function parka(){const g=person(0x2458c8);box(0.35,0.5,0.25,0x3a3a28,0,0.95,-0.3,g);return g}
  function beringin(){const g=new THREE.Group();g.add(parka());if(Assets.db.beringin){const b=Assets.db.beringin.clone();b.position.set(-2.0,0,0);b.rotation.y=Math.PI/2;g.add(b);return g}box(0.9,5,0.9,0x2a1d12,-2.2,2.5,0,g);
    for(const[x,y,r]of[[-2.2,5.6,2.2],[-0.9,4.8,1.3],[-3.6,4.6,1.4]]){const m=new THREE.Mesh(scCanopy,new THREE.MeshLambertMaterial({color:0xffffff,map:noiseTex(0x0f2a19,20,128,10,1,1)}));m.scale.set(r,r*0.78,r);m.position.set(x,y,0);g.add(m)}
    for(let i=0;i<9;i++)box(0.04,2.2,0.04,0x2a1d12,-3.6+i*0.4,3.4,0.3,g);return g}
  const torch=new THREE.PointLight(0xdde8ff,0,22);torch.position.set(0,0,-1.5);cam.add(torch);
  function warung(){const g=new THREE.Group();if(Assets.db.warung){const w=Assets.db.warung.clone();w.position.set(-1.2,0,0);w.rotation.y=Math.PI/2;const p=person(0x886644);p.position.set(-0.6,0,-0.4);const l=new THREE.PointLight(0xffc070,1.6,10);l.position.set(-0.8,2.2,0.8);g.add(w,p,l);return g}box(3,1,1.4,0x6a4a2a,-1,0.5,0,g);box(3.6,0.2,2.2,0x7a2a1a,-1,2.6,0,g);for(const x of[-2.6,0.6])box(0.12,2.6,0.12,0x4a3018,x,1.3,0.7,g);
    for(let i=0;i<5;i++)box(0.18,0.5,0.18,0x40c060,-2+i*0.35,1.25,0.4,g);const p=person(0x886644);p.position.set(-0.2,0,-0.9);const l=new THREE.PointLight(0xffc070,1.4,9);l.position.set(-1,2.3,1);g.add(p,l);return g}
  function pohon(){const g=new THREE.Group();const log=box(9,0.8,0.9,0x3a2616,4,0.5,0,g);log.rotation.y=0.15;for(let i=0;i<7;i++)box(0.15,1.4,0.15,0x2a1d12,0.5+i*1.2,1.1,i%2?0.4:-0.4,g).rotation.z=i-3;return g}
  let spook=null,crossObj=null,crossX=-4.5,powerOn=true,flickerId=null;
  const stopFlicker=()=>{if(flickerId!==null){clearInterval(flickerId);flickerId=null}};
  function makeGarage(){const g=new THREE.Group();for(const x of[-4.3,0.7])box(0.2,3,8,0x4a3f35,x,1.5,-1,g);box(5.2,0.2,8,0x2b2520,-1.8,3,-1,g);
    const l=new THREE.PointLight(0xffc070,1,10);l.position.set(-1.8,2.6,-3);g.add(l);scene.add(g);return g}
  // Self-contained HDR + ACES Filmic Tone Mapping + Bloom (tanpa CDN tambahan, aman di HP)
  r.toneMapping=THREE.NoToneMapping;
  const isGL2=r.capabilities.isWebGL2;
  const hasHF=isGL2||r.extensions.get('OES_texture_half_float');
  const hasHFL=isGL2||r.extensions.get('OES_texture_half_float_linear');
  const rtType=(hasHF&&hasHFL)?THREE.HalfFloatType:THREE.UnsignedByteType;
  const hasDepthTex=isGL2||!!r.extensions.get('WEBGL_depth_texture');
  let rtScene=null,rtCloud=null,rtBloomA=null,rtBloomB=null,rtComp=null;
  const postCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const quadGeo=new THREE.PlaneGeometry(2,2);
  const invProjTmp=new THREE.Matrix4();

  // Half-res volumetric clouds: 3D noise raymarch, bright silver edges, dark undersides, stops strictly behind mountains!
  const cloudMat=new THREE.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{
      tDepth:{value:null},
      uHasDepth:{value:hasDepthTex?1.0:0.0},
      uInvProj:{value:new THREE.Matrix4()},
      uCamWorld:{value:new THREE.Matrix4()},
      uCamPos:{value:new THREE.Vector3()},
      uCamFwd:{value:new THREE.Vector3(0,0,-1)},
      uNear:{value:0.1},
      uFar:{value:260.0},
      uTime:{value:0},
      uMoonDir:{value:procWorld.moonDir.clone()}
    },
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
    fragmentShader:`
      uniform sampler2D tDepth;
      uniform float uHasDepth;
      uniform mat4 uInvProj;
      uniform mat4 uCamWorld;
      uniform vec3 uCamPos;
      uniform vec3 uCamFwd;
      uniform float uNear;
      uniform float uFar;
      uniform float uTime;
      uniform vec3 uMoonDir;
      varying vec2 vUv;

      float hash3(vec3 p){
        p=fract(p*0.3183099+0.1);
        p*=17.0;
        return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
      }
      float noise3(vec3 x){
        vec3 i=floor(x),f=fract(x);
        f=f*f*(3.0-2.0*f);
        return mix(
          mix(mix(hash3(i+vec3(0,0,0)),hash3(i+vec3(1,0,0)),f.x),
              mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
          mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),
              mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),
          f.z
        );
      }
      float fbm3(vec3 p){
        float v=0.0,a=0.5;
        for(int i=0;i<3;i++){
          v+=a*noise3(p);
          p=p*2.04+vec3(1.7,3.1,2.3);
          a*=0.5;
        }
        return v;
      }
      float cloudDensity(vec3 p){
        float hNorm=clamp((p.y-26.0)/30.0,0.0,1.0);
        // Bagian bawah datar tebal, puncak membulat
        float hGrad=smoothstep(0.0,0.22,hNorm)*(1.0-smoothstep(0.68,1.0,hNorm));
        vec3 q=p*0.024+vec3(uTime*0.032,uTime*0.008,uTime*0.065);
        float n=fbm3(q);
        return max(0.0,smoothstep(0.45,0.74,n)*hGrad);
      }
      float linDepth(float d){
        float z=d*2.0-1.0;
        return (2.0*uNear*uFar)/(uFar+uNear-z*(uFar-uNear));
      }

      void main(){
        vec4 ndc=vec4(vUv*2.0-1.0,-1.0,1.0);
        vec4 vp=uInvProj*ndc;
        vec3 rdView=normalize(vp.xyz/vp.w);
        vec3 rd=normalize((uCamWorld*vec4(rdView,0.0)).xyz);

        // Hanya gambar di atas horizon
        if(rd.y<=0.02){gl_FragColor=vec4(0.0);return;}

        float cMin=26.0,cMax=56.0;
        float t0=(cMin-uCamPos.y)/rd.y;
        float t1=(cMax-uCamPos.y)/rd.y;
        float tNear=max(0.0,min(t0,t1));
        float tFar=min(max(t0,t1),245.0);
        if(tFar<=tNear){gl_FragColor=vec4(0.0);return;}

        // Berhenti tepat di belakang gunung! (depth occlusion)
        if(uHasDepth>0.5){
          float dRaw=texture2D(tDepth,vUv).r;
          if(dRaw<0.9999){
            float eyeZ=linDepth(dRaw);
            float viewCos=max(dot(rd,normalize(uCamFwd)),0.15);
            float sceneDist=eyeZ/viewCos;
            if(sceneDist<=tNear){gl_FragColor=vec4(0.0);return;}
            tFar=min(tFar,sceneDist);
          }
        }

        // Ray marching di dalam lapisan awan
        float mu=dot(rd,normalize(uMoonDir));
        float g=0.72;
        float hg=0.25*(1.0-g*g)/pow(max(0.05,1.0+g*g-2.0*g*mu),1.5);
        float stepLen=(tFar-tNear)/14.0;
        float trans=1.0;
        vec3 accum=vec3(0.0);
        float jitter=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
        float t=tNear+stepLen*jitter;

        for(int i=0;i<14;i++){
          if(trans<0.04)break;
          vec3 p=uCamPos+rd*t;
          float dens=cloudDensity(p);
          if(dens>0.01){
            // Light march 3 langkah menuju bulan (pinggiran terang, bawah gelap!)
            float lAcc=0.0;
            vec3 lp=p;
            for(int j=0;j<3;j++){
              lp+=uMoonDir*7.5;
              lAcc+=cloudDensity(lp);
            }
            float lTrans=exp(-lAcc*1.8);
            float hNorm=clamp((p.y-26.0)/30.0,0.0,1.0);
            float powder=1.0-exp(-dens*2.4);
            // Awan malam abu-abu gelap realistis (bawah pekat, pinggiran abu terang halus, anti silau!)
            vec3 darkBase=vec3(0.030,0.033,0.040)*(0.65+0.45*hNorm);
            float hgClamped=min(hg,1.35);
            vec3 moonEdge=vec3(0.14,0.155,0.18)*(lTrans*(0.28+hgClamped*0.36)*(0.45+0.55*powder));
            vec3 cCol=darkBase+moonEdge;
            float alpha=1.0-exp(-dens*stepLen*0.12);
            accum+=cCol*alpha*trans;
            trans*=(1.0-alpha);
          }
          t+=stepLen;
        }
        // Fade halus ke horizon agar menyatu dengan langit
        float horFade=smoothstep(0.01,0.18,rd.y);
        float a=(1.0-trans)*horFade;
        gl_FragColor=vec4(accum*horFade,a);
      }
    `
  });
  const cloudScene=new THREE.Scene();cloudScene.add(new THREE.Mesh(quadGeo,cloudMat));

  // Gabung awan setengah resolusi dengan bilateral edge smoothing (tepi gunung tajam, awan halus!)
  const mergeMat=new THREE.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{
      tScene:{value:null},
      tCloud:{value:null},
      tDepth:{value:null},
      uHasDepth:{value:hasDepthTex?1.0:0.0},
      uTexel:{value:new THREE.Vector2(1/256,1/256)}
    },
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
    fragmentShader:`
      uniform sampler2D tScene;
      uniform sampler2D tCloud;
      uniform sampler2D tDepth;
      uniform float uHasDepth;
      uniform vec2 uTexel;
      varying vec2 vUv;
      void main(){
        vec3 base=texture2D(tScene,vUv).rgb;
        float d0=uHasDepth>0.5?texture2D(tDepth,vUv).r:1.0;
        vec4 cSum=vec4(0.0);
        float wSum=0.0;
        // 5-tap depth-aware smoothing filter (unrolled, 100% aman di semua driver WebGL HP)
        vec4 c0=texture2D(tCloud,vUv);cSum+=c0*2.0;wSum+=2.0;
        vec2 u1=vUv+vec2(uTexel.x,0.0);float w1=uHasDepth>0.5?exp(-abs(d0-texture2D(tDepth,u1).r)*220.0):1.0;cSum+=texture2D(tCloud,u1)*w1;wSum+=w1;
        vec2 u2=vUv+vec2(-uTexel.x,0.0);float w2=uHasDepth>0.5?exp(-abs(d0-texture2D(tDepth,u2).r)*220.0):1.0;cSum+=texture2D(tCloud,u2)*w2;wSum+=w2;
        vec2 u3=vUv+vec2(0.0,uTexel.y);float w3=uHasDepth>0.5?exp(-abs(d0-texture2D(tDepth,u3).r)*220.0):1.0;cSum+=texture2D(tCloud,u3)*w3;wSum+=w3;
        vec2 u4=vUv+vec2(0.0,-uTexel.y);float w4=uHasDepth>0.5?exp(-abs(d0-texture2D(tDepth,u4).r)*220.0):1.0;cSum+=texture2D(tCloud,u4)*w4;wSum+=w4;
        vec4 cloud=wSum>0.0001?cSum/wSum:vec4(0.0);
        // Jaga gunung di depan tetap 100% bebas awan
        float skyMask=uHasDepth>0.5?smoothstep(0.998,0.9999,d0):1.0;
        float a=clamp(cloud.a*skyMask,0.0,1.0);
        vec3 col=base*(1.0-a)+cloud.rgb*skyMask;
        gl_FragColor=vec4(col,1.0);
      }
    `
  });
  const mergeScene=new THREE.Scene();mergeScene.add(new THREE.Mesh(quadGeo,mergeMat));

  const blurMat=new THREE.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{
      tInput:{value:null},
      uTexel:{value:new THREE.Vector2(1/512,1/512)},
      uDir:{value:new THREE.Vector2(1,0)},
      uThreshold:{value:0.95}
    },
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
    fragmentShader:`
      uniform sampler2D tInput;
      uniform vec2 uTexel;
      uniform vec2 uDir;
      uniform float uThreshold;
      varying vec2 vUv;
      vec3 samp(vec2 uv){
        vec3 c=texture2D(tInput,uv).rgb;
        if(uThreshold>0.0){
          float l=dot(c,vec3(0.2126,0.7152,0.0722));
          float m=smoothstep(uThreshold,uThreshold+0.45,l);
          c*=m;
        }
        return c;
      }
      void main(){
        vec2 o=uDir*uTexel;
        vec3 sum=samp(vUv)*0.227027;
        sum+=samp(vUv+o*1.384615)*0.316216;
        sum+=samp(vUv-o*1.384615)*0.316216;
        sum+=samp(vUv+o*3.230769)*0.070270;
        sum+=samp(vUv-o*3.230769)*0.070270;
        gl_FragColor=vec4(sum,1.0);
      }
    `
  });
  const blurScene=new THREE.Scene();blurScene.add(new THREE.Mesh(quadGeo,blurMat));

  const prevViewProj=new THREE.Matrix4();
  const currViewProj=new THREE.Matrix4();
  const invCurrViewProj=new THREE.Matrix4();
  let hasPrevVP=false,shakeAmt=0,lastDt=0.016;

  const compMat=new THREE.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{
      tScene:{value:null},
      tBloom:{value:null},
      tDepth:{value:null},
      uHasDepth:{value:hasDepthTex?1.0:0.0},
      uPrevVP:{value:new THREE.Matrix4()},
      uInvVP:{value:new THREE.Matrix4()},
      uNear:{value:0.1},
      uFar:{value:260.0},
      uBlurScale:{value:0.0},
      uForwardMove:{value:0.0},
      uTime:{value:0.0},
      uExposure:{value:1.14},
      uBloomStr:{value:0.24}
    },
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
    fragmentShader:`
      uniform sampler2D tScene;
      uniform sampler2D tBloom;
      uniform sampler2D tDepth;
      uniform float uHasDepth;
      uniform mat4 uPrevVP;
      uniform mat4 uInvVP;
      uniform float uNear;
      uniform float uFar;
      uniform float uBlurScale;
      uniform float uForwardMove;
      uniform float uTime;
      uniform float uExposure;
      uniform float uBloomStr;
      varying vec2 vUv;

      float linDepth(float d){
        float z=d*2.0-1.0;
        return (2.0*uNear*uFar)/(uFar+uNear-z*(uFar-uNear));
      }
      vec3 aces(vec3 x){
        return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);
      }

      void main(){
        vec3 sceneCol=texture2D(tScene,vUv).rgb;

        // Motion blur berbasis posisi kamera frame sebelumnya & jarak piksel (angkot tetap tajam!)
        if(uHasDepth>0.5&&uBlurScale>0.005){
          float d0=texture2D(tDepth,vUv).r;
          float z0=linDepth(d0);
          // Mask kabin angkot (< 2.95 m): jangan diburamkan & jangan tercampur latar
          if(z0>=2.95&&d0<0.9999){
            vec4 clip=vec4(vUv*2.0-1.0,d0*2.0-1.0,1.0);
            vec4 wp=uInvVP*clip;
            wp/=wp.w;
            // Kompensasi gerak maju dunia ke +Z saat angkot melaju ke -Z
            wp.z-=uForwardMove;
            vec4 prevClip=uPrevVP*wp;
            vec2 prevUv=(prevClip.xy/max(prevClip.w,0.0001))*0.5+0.5;
            vec2 vel=(vUv-prevUv)*uBlurScale;
            // Yang dekat lebih buram daripada yang jauh
            float distW=clamp(14.0/(z0+2.5),0.06,1.0);
            vel*=distW;
            float vLen=length(vel);
            if(vLen>0.032)vel*=0.032/vLen;

            vec3 acc=sceneCol*2.0;
            float wSum=2.0;
            // 4 sample unrolled: tolak piksel angkot supaya tidak bocor warna!
            vec2 uv1=clamp(vUv+vel*0.5,0.0,1.0);
            if(linDepth(texture2D(tDepth,uv1).r)>=2.95){acc+=texture2D(tScene,uv1).rgb*1.2;wSum+=1.2;}
            vec2 uv2=clamp(vUv+vel,0.0,1.0);
            if(linDepth(texture2D(tDepth,uv2).r)>=2.95){acc+=texture2D(tScene,uv2).rgb*0.8;wSum+=0.8;}
            vec2 uv3=clamp(vUv-vel*0.5,0.0,1.0);
            if(linDepth(texture2D(tDepth,uv3).r)>=2.95){acc+=texture2D(tScene,uv3).rgb*1.2;wSum+=1.2;}
            vec2 uv4=clamp(vUv-vel,0.0,1.0);
            if(linDepth(texture2D(tDepth,uv4).r)>=2.95){acc+=texture2D(tScene,uv4).rgb*0.8;wSum+=0.8;}
            sceneCol=acc/wSum;
          }
        }

        // Bloom lebih kuat + ACES Filmic tone mapping
        vec3 hdr=(sceneCol+texture2D(tBloom,vUv).rgb*uBloomStr)*uExposure;
        vec3 col=aces(hdr);

        // Color grading: gelap agak biru, terang agak hangat, kontras naik halus (tanpa menghitamkan jalan!)
        float luma=dot(col,vec3(0.2126,0.7152,0.0722));
        vec3 coolShadow=vec3(0.90,0.95,1.10);
        vec3 warmHigh=vec3(1.08,1.01,0.92);
        col*=mix(coolShadow,warmHigh,smoothstep(0.18,0.82,luma));
        col=mix(col,col*col*(3.0-2.0*col),0.18);

        // Vignette tipis di pinggir layar
        vec2 vc=vUv-0.5;
        float vig=1.0-smoothstep(0.38,0.94,length(vc)*1.26)*0.22;
        col*=vig;

        // Film grain tipis bergerak
        float grain=fract(sin(dot(vUv*512.0+fract(uTime*17.3)*100.0,vec2(12.9898,78.233)))*43758.5453)-0.5;
        col+=grain*0.022;

        gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);
      }
    `
  });
  const compScene=new THREE.Scene();compScene.add(new THREE.Mesh(quadGeo,compMat));

  function makeRT(w,h,withDepth){
    const opts={type:rtType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,format:THREE.RGBAFormat,depthBuffer:true,stencilBuffer:false};
    if(withDepth&&hasDepthTex){
      opts.depthTexture=new THREE.DepthTexture(Math.max(1,w),Math.max(1,h));
      opts.depthTexture.type=isGL2?THREE.UnsignedIntType:THREE.UnsignedShortType;
    }
    return new THREE.WebGLRenderTarget(Math.max(1,w),Math.max(1,h),opts);
  }
  function makeCloudRT(w,h){
    return new THREE.WebGLRenderTarget(Math.max(1,w),Math.max(1,h),{
      type:THREE.UnsignedByteType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,format:THREE.RGBAFormat,depthBuffer:false,stencilBuffer:false
    });
  }
  function resizeRT(w,h){
    const pr=r.getPixelRatio(),rw=Math.max(1,Math.floor(w*pr)),rh=Math.max(1,Math.floor(h*pr));
    const bw=Math.max(1,Math.floor(rw*0.5)),bh=Math.max(1,Math.floor(rh*0.5));
    if(rtScene)rtScene.dispose();if(rtCloud)rtCloud.dispose();if(rtComp)rtComp.dispose();
    if(rtBloomA)rtBloomA.dispose();if(rtBloomB)rtBloomB.dispose();
    rtScene=makeRT(rw,rh,true);
    rtComp=makeRT(rw,rh,false);
    rtCloud=makeCloudRT(bw,bh);
    rtBloomA=makeRT(bw,bh,false);
    rtBloomB=makeRT(bw,bh,false);
    blurMat.uniforms.uTexel.value.set(1/bw,1/bh);
    mergeMat.uniforms.uTexel.value.set(1/bw,1/bh);
  }
  function renderFrame(){
    if(!rtScene||!rtCloud||!rtComp||!rtBloomA||!rtBloomB){r.render(scene,cam);return}
    // 1. Render scene utama ke HDR target (beserta depth buffer)
    r.setRenderTarget(rtScene);r.render(scene,cam);

    // 2. Render volumetric clouds di SETENGAH resolusi (raymarch 3D noise + berhenti di belakang gunung)
    cam.updateMatrixWorld();
    invProjTmp.copy(cam.projectionMatrix).invert();
    cloudMat.uniforms.tDepth.value=hasDepthTex?rtScene.depthTexture:null;
    cloudMat.uniforms.uInvProj.value.copy(invProjTmp);
    cloudMat.uniforms.uCamWorld.value.copy(cam.matrixWorld);
    cam.getWorldPosition(cloudMat.uniforms.uCamPos.value);
    cam.getWorldDirection(cloudMat.uniforms.uCamFwd.value);
    cloudMat.uniforms.uTime.value=clock;
    r.setRenderTarget(rtCloud);r.render(cloudScene,postCam);

    // 3. Gabung awan dengan bilateral edge smoothing ke rtComp
    mergeMat.uniforms.tScene.value=rtScene.texture;
    mergeMat.uniforms.tCloud.value=rtCloud.texture;
    mergeMat.uniforms.tDepth.value=hasDepthTex?rtScene.depthTexture:null;
    r.setRenderTarget(rtComp);r.render(mergeScene,postCam);

    // 4. Bloom + ACES Filmic Tone Mapping
    blurMat.uniforms.tInput.value=rtComp.texture;
    blurMat.uniforms.uDir.value.set(1.0,0.0);
    blurMat.uniforms.uThreshold.value=0.95;
    r.setRenderTarget(rtBloomA);r.render(blurScene,postCam);
    blurMat.uniforms.tInput.value=rtBloomA.texture;
    blurMat.uniforms.uDir.value.set(0.0,1.0);
    blurMat.uniforms.uThreshold.value=0.0;
    r.setRenderTarget(rtBloomB);r.render(blurScene,postCam);
    currViewProj.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    invCurrViewProj.copy(currViewProj).invert();
    if(!hasPrevVP){prevViewProj.copy(currViewProj);hasPrevVP=true;}
    compMat.uniforms.tScene.value=rtComp.texture;
    compMat.uniforms.tBloom.value=rtBloomB.texture;
    compMat.uniforms.tDepth.value=hasDepthTex?rtScene.depthTexture:null;
    compMat.uniforms.uPrevVP.value.copy(prevViewProj);
    compMat.uniforms.uInvVP.value.copy(invCurrViewProj);
    compMat.uniforms.uBlurScale.value=Math.min(1.0,Math.abs(speed)/14.0)*0.75;
    compMat.uniforms.uForwardMove.value=speed*lastDt;
    compMat.uniforms.uTime.value=clock;
    r.setRenderTarget(null);r.render(compScene,postCam);
    prevViewProj.copy(currViewProj);
  }

  function resize(){r.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();resizeRT(innerWidth,innerHeight)}
  addEventListener('resize',resize);resize();
  return{
    reset(){stopFlicker();if(crossObj){scene.remove(crossObj);crossObj=null}this.foot(false);speed=0;prevSpeed=0;travel=0;turn=null;steerAngle=0;carYaw=0;carRoll=0;latVel=0;camLagYaw=0;camLagRoll=0;camLagX=0;camLagZ=0;camLagPitch=0;scenery.clearSign();this.power(true);this.clear();if(garage)scene.remove(garage);garage=makeGarage();car.position.x=-1.8;car.rotation.set(0,0,0);camPrevCarYaw=0;camPrevCarX=-1.8;Input.yaw=Input.pitch=0},
    get speed(){return speed},get target(){return target},
    spawn(c,far,n=1){if(target)scene.remove(target);targetArrow=null;targetRing=null;if(c==null){target=null;return}
      target=c==='warung'?warung():c==='pohon'?pohon():c==='halte'?beringin():c==='sign'?new THREE.Group():person(c);if(c==='sign'){box(0.12,2,0.12,0xdddddd,0,1,0,target);const sb=box(1,0.6,0.1,0xf2b900,0,2.2,0,target);sb.material=sb.material.clone();sb.material.emissive.set(0x604800)}
      for(let i=1;i<n;i++){const p=person([0x777777,0x8a4b3a,0x3f6f5f,0x6b5b95][i-1]);p.position.set(-(i%2)*0.5,0,i*0.6);target.add(p)}
      const arrowColor=c==='sign'?0x3dff7a:0xf2b900;
      targetArrowBaseY=c==='halte'?4.2:c==='warung'?3.8:c==='sign'?3.3:c==='pohon'?2.6:2.75;
      const mk=makeDropArrow(arrowColor,targetArrowBaseY);
      targetArrow=mk.arrow;targetRing=mk.ring;
      target.add(targetArrow,targetRing);
      target.position.set(-4,0,-far);scene.add(target)},
    power(v){stopFlicker();powerOn=!!v;lamp.visible=powerOn;hemi.intensity=powerOn?0.55:0.3},
    isFoot:false,
    foot(v){this.isFoot=!!v;if(!v&&van){travel-=walked;scenery.update(-walked);car.position.x=parkX;if(target)target.position.z-=walked;for(const m of moving)m.position.z=(((m.position.z-walked+140)%150)+150)%150-140}
      if(v){parkX=car.position.x}walked=0;torch.intensity=v?1.3:0;car.children.forEach(o=>{if(o!==cam&&o!==rain)o.visible=!v&&(o===fallbackCab?!glbCab:(!wipers.includes(o)||rain.visible))});if(van){scene.remove(van);van=null}
      if(v){speed=0;if(Assets.db.angkot){van=Assets.db.angkot.clone();van.scale.set(1.12,1.12,1.12);const dp=van.getObjectByName('Pintu_Supir');if(dp)dp.rotation.y=0.9}else{van=new THREE.Group();box(2.2,1.6,3.6,0x8a6d00,0,1.1,0,van);for(const x of[-0.7,0.7]){const tl=box(0.3,0.2,0.05,0xff2020,x,0.8,1.83,van);tl.material=tl.material.clone();tl.material.emissive.set(0xaa0000)}}van.position.set(car.position.x,0,5);van.userData.x=car.position.x;scene.add(van)}},
    noGarage(){if(garage){scene.remove(garage);garage=null}},doorOpen(v){doorTarget=v?1:0},driverDoor(v){if(glbDoorSup)glbDoorSup.rotation.y=v?1.0:0},
    ghost(d){if(spook)scene.remove(spook);spook=null;if(d!=null){spook=parka();spook.position.set(3.2+off(-d),0,-d);scene.add(spook)}},
    weather(v){rain.visible=v;wipers.forEach(w=>w.visible=v)},
    board(c,mid,n=1,umbrella){if(rider)car.remove(rider);rider=null;if(c!=null){rider=c==='parka'?parka():person(c);rider.position.set(mid?0:-0.75,0.3,mid?1:1.5);
      for(let i=1;i<n;i++){const p=person(umbrella?0x1c1c22:[0x777777,0x8a4b3a,0x3f6f5f,0x6b5b95][i-1]);const seat=[[0.75,1.9],[-0.75,0.8],[0.75,1.2],[-0.75,2.2],[0.75,0.6],[0.75,2.5]][i-1];p.position.set(seat[0]-rider.position.x,0,seat[1]-rider.position.z);rider.add(p)}
      if(umbrella)for(const p of[rider,...rider.children.filter(o=>o.type==='Group')]){const u=new THREE.Mesh(umbGeo,new THREE.MeshLambertMaterial({color:0xffffff,map:noiseTex(0x0c0d12,16,64,8,1,1),side:THREE.DoubleSide}));u.position.y=1.64;p.add(u)}
      car.add(rider)}if(Input.playing){doorTarget=1;Sound.after(1400,()=>{doorTarget=0})}},
    setTheme(name){scenery.set(name,hemi);if(procWorld.skyColor){scene.background.copy(procWorld.skyColor);scene.fog.color.copy(procWorld.skyColor)}},
    turnAhead(d){turn=travel+d;scenery.turnSign(d)},
    shake(a=1.0){shakeAmt=Math.max(shakeAmt,a)},
    jumpscare3D(kind='muka',dur=1.6){triggerJs3D(kind,dur)},
    shadowCross(){
      if(crossObj)scene.remove(crossObj);
      crossObj=person(0x090b0f);crossObj.position.set(-4.5,0,-24);crossX=-4.5;scene.add(crossObj);
    },
    flickerLamp(){
      stopFlicker();let n=0;flickerId=setInterval(()=>{lamp.visible=n%2===1;hemi.intensity=lamp.visible?0.55:0.15;if(++n>5){stopFlicker();lamp.visible=powerOn;hemi.intensity=powerOn?0.55:0.3}},140);
    },
    clear(){this.ghost(null);this.weather(false);this.spawn(null);this.board(null)},get x(){return car.position.x},
    update(dt){
      const h=Input.held;
      const go=Story.canDrive;
      if(go&&h.gas&&!h.brake)speed+=(speed<0?12:6)*dt;
      else if(go&&h.brake&&speed>0){if(speed>6.5)Sound.brake();speed=Math.max(0,speed-12*dt);}
      else if(go&&h.brake&&speed<=0)speed-=4*dt;
      else{const k=(!go?12:2.5)*dt;speed=speed>0?Math.max(0,speed-k):Math.min(0,speed+k)}
      speed=Math.max(-4,Math.min(16,speed));
      const onFoot=!!(this.isFoot||Story.running||Story.walking);
      const steerInput=go||onFoot?(h.right?1:0)-(h.left?1:0):0;
      const steerRate=steerInput!==0?5.2:4.4;
      steerAngle+=(steerInput-steerAngle)*(1-Math.exp(-dt*steerRate));
      if(Math.abs(steerAngle)<0.0008&&steerInput===0)steerAngle=0;
      if(onFoot){
        const jy=(typeof Input.joyY==='number')?Input.joyY:0;
        const jx=(typeof Input.joyX==='number')?Input.joyX:0;
        const fwdKey=(h.gas||h.run?1:0)-(h.brake?1:0);
        const fwd=Math.abs(jy)>0.08?-jy:fwdKey;
        const maxSpd=Story.running?(h.run?5.6:4.2):(h.run?4.8:3.8);
        let desired=fwd*(fwd>=0?maxSpd:2.8);
        // Batas jalan kaki agar tidak keluar area map
        if(walked>=85&&desired>0)desired=0;
        if(walked<=-12&&desired<0)desired=0;
        speed=desired;
        walked+=speed*dt;
        walked=Math.max(-12,Math.min(85,walked));
        if(van)van.position.z+=speed*dt;
        const latJoy=Math.abs(jx)>0.08?jx:steerInput;
        car.position.x=Math.max(-4.6,Math.min(4.6,car.position.x+latJoy*3.4*dt));
      }
      travel+=speed*dt;
      if(!onFoot){
        const absSpd=Math.abs(speed);
        const speedFactor=Math.min(1,absSpd/5.0);
        const dirSign=speed>=-0.05?1:-1;
        const curveForce=-C2(travel)*speed*absSpd*0.35;
        const targetLatVel=steerAngle*Math.min(absSpd,10)*0.48*dirSign+curveForce;
        latVel+=(targetLatVel-latVel)*(1-Math.exp(-dt*6.5));
        const nextX=car.position.x+latVel*dt;
        const hitEdge=nextX<-2.8||nextX>2.8;
        car.position.x=Math.max(-2.8,Math.min(2.8,nextX));
        if(hitEdge)latVel*=0.2;
        const edgeFactor=hitEdge?0.25:1.0;
        const curveYaw=Math.max(-0.22,Math.min(0.22,-C2(travel)*speed*0.48));
        const targetYaw=-steerAngle*0.28*speedFactor*dirSign*edgeFactor+curveYaw;
        carYaw+=(targetYaw-carYaw)*(1-Math.exp(-dt*5.2));
        const targetRoll=steerAngle*0.048*speedFactor+Math.max(-0.045,Math.min(0.045,C2(travel)*speed*0.095));
        carRoll+=(targetRoll-carRoll)*(1-Math.exp(-dt*5.0));
      }else{
        latVel=0;
        carYaw*=Math.exp(-dt*8.0);
        carRoll*=Math.exp(-dt*8.0);
      }
      car.rotation.y=carYaw;
      car.rotation.z=carRoll;
      const wheelRotZ=-steerAngle*1.45;
      wheel.rotation.z=wheelRotZ;
      if(glbSetir)glbSetir.rotation.z=wheelRotZ;
      driverHands.rotation.z=wheelRotZ*0.94;
      for(let wi=0;wi<glbWheels.length;wi++){
        const rw=glbWheels[wi];
        if(wi<2)rw.rotation.y=-steerAngle*0.42;
        rw.rotation.x-=speed*dt*2.8;
      }
      if(glbDoorPen){doorCur+=(doorTarget-doorCur)*Math.min(1,dt*6);glbDoorPen.position.x=doorCur>0.03?-0.84:-0.75;glbDoorPen.position.z=-0.06+doorCur*0.88}
      lastDt=dt;
      if(!onFoot&&dt>0){
        const dYaw=carYaw-camPrevCarYaw;
        const dX=car.position.x-camPrevCarX;
        camLagYaw+=dYaw*0.92;
        camLagYaw*=Math.exp(-dt*3.4);
        camLagYaw=Math.max(-0.34,Math.min(0.34,camLagYaw));
        camLagX-=dX*0.35;
        camLagX*=Math.exp(-dt*4.2);
        camLagX=Math.max(-0.16,Math.min(0.16,camLagX));
        const targetLagRoll=-carRoll*0.55;
        camLagRoll+=(targetLagRoll-camLagRoll)*(1-Math.exp(-dt*3.6));
        const accel=Math.max(-18,Math.min(18,(speed-prevSpeed)/dt));
        const targetZ=Math.max(-0.07,Math.min(0.07,accel*0.0045));
        const targetPitch=Math.max(-0.032,Math.min(0.032,accel*0.0018));
        camLagZ+=(targetZ-camLagZ)*(1-Math.exp(-dt*4.5));
        camLagPitch+=(targetPitch-camLagPitch)*(1-Math.exp(-dt*4.8));
      }else{
        camLagYaw*=Math.exp(-dt*7.0);
        camLagX*=Math.exp(-dt*7.0);
        camLagRoll*=Math.exp(-dt*7.0);
        camLagZ*=Math.exp(-dt*7.0);
        camLagPitch*=Math.exp(-dt*7.0);
      }
      camPrevCarYaw=carYaw;
      camPrevCarX=car.position.x;
      prevSpeed=speed;
      const spdShake=Math.max(0,(Math.abs(speed)-6.0)/10.0)*0.008;
      const totalShake=spdShake+shakeAmt*0.092;
      shakeAmt*=Math.exp(-dt*3.4);
      const sx=totalShake>0.0005?(Math.sin(clock*32.0)+Math.cos(clock*51.0))*0.5*totalShake:0;
      const sy=totalShake>0.0005?(Math.cos(clock*37.0)+Math.sin(clock*59.0))*0.5*totalShake:0;
      cam.position.x=camBaseX+camLagX+sx;
      cam.position.y=camBaseY+(Story.running&&speed?Math.sin(clock*11)*0.08:0)+sy;
      cam.position.z=camBaseZ+camLagZ;
      clock+=dt;if(rain.visible){for(let i=1;i<900;i+=3){drops[i]-=9*dt;if(drops[i]<0)drops[i]+=6}dg.attributes.position.needsUpdate=true;wipers.forEach(w=>w.rotation.z=Math.sin(clock*3))}
      if(target)target.position.z+=speed*dt;
      if(garage){garage.position.z+=speed*dt;if(garage.position.z>20){scene.remove(garage);garage=null}}
      for(const m of moving){m.position.z+=speed*dt;if(m.position.z>10)m.position.z-=150;else if(m.position.z<-140)m.position.z+=150}
      for(const m of moving)m.position.x=m.userData.x+off(m.position.z);
      for(const m of roads){const z=m.position.z;m.rotation.y=Math.atan((off(z+1)-off(z-1))/2)}
      if(target){
        target.position.x=-4+off(target.position.z);
        if(targetArrow){
          targetArrow.position.y=targetArrowBaseY+Math.sin(clock*4.2)*0.45;
          targetArrow.rotation.y=clock*1.4;
        }
        if(targetRing){
          const pulse=1.0+Math.sin(clock*4.2)*0.16;
          targetRing.scale.set(pulse,pulse,1);
          targetRing.material.opacity=0.48+(Math.sin(clock*4.2)*0.5+0.5)*0.36;
        }
      }
      if(van)van.position.x=van.userData.x+off(van.position.z);
      scenery.update(speed*dt);
      cam.rotation.set(Input.pitch+camLagPitch+sy*0.18,Input.yaw+camLagYaw+sx*0.14,camLagRoll+(sx-sy)*0.12);
      cam.getWorldPosition(camWorldTmp);
      procWorld.update(speed*dt,dt,camWorldTmp);
      if(crossObj){animateNpc(crossObj,clock,'walk');crossX+=5.2*dt;crossObj.position.z+=speed*dt*0.35;crossObj.position.x=crossX+off(crossObj.position.z);crossObj.rotation.y=Math.PI/2;if(crossX>5){scene.remove(crossObj);crossObj=null}}
      if(target)animateNpc(target,clock,'wave');
      if(rider)animateNpc(rider,clock,'sit');
      // Animasi jumpscare 3D penuh menerjang ke layar + rambut berkibar + cakar + strobo darah + zoom FOV
      if(jsTimer>0){
        jsTimer=Math.max(0,jsTimer-dt);
        const p=1.0-jsTimer/Math.max(jsDur,0.1);
        const rush=Math.min(1.0,p*4.8);
        const punch=Math.sin(rush*Math.PI*0.5);
        if(jsKind==='muka'){
          jsGroup.position.set(Math.sin(clock*72)*0.06*(1-p*0.35),-0.02+Math.cos(clock*61)*0.045,-2.6+punch*1.98);
          jsHead.rotation.set(Math.sin(clock*48)*0.18,Math.cos(clock*41)*0.24,Math.sin(clock*65)*0.22);
          jsJaw.scale.y=1.0+Math.abs(Math.sin(clock*32))*0.85;
          for(const cl of jsClaws){
            cl.g.position.set(cl.s*(0.36-punch*0.13),-0.20+punch*0.14+Math.sin(clock*46+cl.s)*0.04,0.20+punch*0.26);
            cl.g.rotation.z=cl.s*(-0.24+Math.sin(clock*52)*0.22);
          }
          for(const hl of jsHairLocks){
            hl.m.rotation.z=hl.s*(0.10+hl.h*0.08)+Math.sin(clock*40+hl.h*1.4)*0.18;
          }
        }else if(jsKind==='kaki'){
          jsFeet.position.set(Math.sin(clock*18)*0.08,0.72-punch*0.76,-0.15+punch*0.22);
          jsFeet.rotation.z=Math.sin(clock*15)*0.14;
        }else if(jsKind==='tangan'){
          jsGrab.position.set(Math.sin(clock*64)*0.05,-0.58+punch*0.62,-0.22+punch*0.16);
          jsGrab.rotation.x=-0.12+Math.sin(clock*44)*0.14;
        }
        jsLight.color.setHex(Math.sin(clock*52)>0?0xff120e:0xffe4d8);
        jsLight.intensity=6.5+Math.sin(clock*68)*4.5;
        shakeAmt=Math.max(shakeAmt,0.75*(1-p*0.35));
        cam.fov=70-punch*20+Math.sin(clock*58)*3.0;cam.updateProjectionMatrix();
        if(jsTimer<=0){
          jsGroup.visible=false;jsFeet.visible=false;jsGrab.visible=false;
          jsLight.intensity=0;cam.fov=70;cam.updateProjectionMatrix();
        }
      }
      renderFrame();
    }
  };
})();

// === sound.js ===
const SFX_FILES={
  radio:    'audio/am radio static.mp3',
  brake:    'audio/car brake squeal.mp3',
  horn:     'audio/car horn.mp3',
  rain:     'audio/car rain interior.mp3',
  coin:     'audio/coin drop.mp3',
  riser:    'audio/creepy riser.mp3',
  drone:    'audio/dark horror drone.mp3',
  heart:    'audio/heartbeat fast.mp3',
  boom:     'audio/horror boom hit.mp3',
  scream:   'audio/jumpscare scream screech.mp3',
  click:    'audio/light switch click.mp3',
  crickets: 'audio/night crickets forest.mp3',
  door:     'audio/old car door slam.mp3',
  knock:    'audio/wood knock roof.mp3',
  engIdle:  'audio/old car engine idle loop.mp3',
  engDrive: 'audio/van engine driving interior.mp3',
  engDiesel:'audio/diesel engine loop.mp3',
};
const Sound={
  ctx:null,timers:new Set(),sfx:{},loops:{},_rainVol:0,_statVol:0,_lastBrake:0,
  _vol(){return Math.max(0,Math.min(1,(typeof settings!=='undefined'?settings.volume:70)/100))},
  _loadAudio(key,loop=false){
    const file=SFX_FILES[key];if(!file)return null;
    const a=new Audio(encodeURI(file));a.preload='auto';a.loop=loop;return a;
  },
  _playSfx(key,vol=0.85,rate=1.0){
    const a=this.sfx[key]??this._loadAudio(key,false);if(!a)return false;
    this.sfx[key]=a;
    try{
      const c=a.cloneNode();
      c.volume=Math.max(0,Math.min(1,vol*this._vol()));
      c.playbackRate=rate;
      c.play().catch(()=>{});
      return true;
    }catch(e){return false;}
  },
  _setLoop(key,targetVol){
    const v=Math.max(0,Math.min(1,targetVol*this._vol()));
    let a=this.loops[key];
    if(v<=0.005){if(a&&!a.paused){a.pause();a.volume=0;}return;}
    if(!a){a=this._loadAudio(key,true);if(!a)return;this.loops[key]=a;}
    a.volume=v;
    if(a.paused)a.play().catch(()=>{});
  },
  pauseLoops(){for(const a of Object.values(this.loops)){try{a.pause()}catch(e){}}},
  _setEngineLayer(key,vol,rate=1.0){
    const v=Math.max(0,Math.min(1,vol*this._vol()));
    let a=this.loops[key];
    if(v<=0.005){if(a&&!a.paused){a.pause();a.volume=0;}return false;}
    if(!a){a=this._loadAudio(key,true);if(!a)return false;a.addEventListener('error',()=>{a._failed=true},{once:true});this.loops[key]=a;}
    if(a._failed)return false;
    a.volume=v;
    a.playbackRate=Math.max(0.55,Math.min(2.0,rate));
    if(a.paused)a.play().catch(()=>{});
    return true;
  },
  engineMix(speed,active){
    if(!active){
      this._setEngineLayer('engIdle',0);
      this._setEngineLayer('engDrive',0);
      this._setEngineLayer('engDiesel',0);
      return false;
    }
    const spd=Math.abs(speed||0);
    const t=Math.min(1,spd/12);
    // Crossfade halus: idle saat diam -> driving interior + diesel rumble saat ngegas
    const idleVol=0.38*(1-t*0.65);
    const driveVol=0.06+0.52*t;
    const dieselVol=0.14+0.26*t;
    const a=this._setEngineLayer('engIdle',idleVol,0.92+t*0.45);
    const b=this._setEngineLayer('engDrive',driveVol,0.82+t*0.62);
    const c=this._setEngineLayer('engDiesel',dieselVol,0.78+t*0.54);
    return a||b||c;
  },
  init(){
    if(!this.ctx){const C=window.AudioContext||window.webkitAudioContext;this.ctx=new C();this.out=this.ctx.createGain();this.out.connect(this.ctx.destination)}
    this.ctx.resume();
    // Preload MP3 SFX bank
    for(const k of Object.keys(SFX_FILES)){
      if(!this.sfx[k]&&!['drone','crickets','rain','radio','heart','engIdle','engDrive','engDiesel'].includes(k))this.sfx[k]=this._loadAudio(k,false);
    }
  },
  coin(){if(!this._playSfx('coin',0.85))this.tone(900,0.15,0.1)},
  click(){if(!this._playSfx('click',0.75))this.tone(180,0.05,0.12,'square')},
  crank(){this.click();this.tone(68,0.11,0.22,'sawtooth');this.after(65,()=>this.tone(54,0.09,0.18,'sawtooth'))},
  knock(){if(!this._playSfx('knock',0.95)){this.tone(100,0.08,0.28,'square');this.after(160,()=>this.tone(115,0.08,0.25,'square'));this.after(320,()=>this.tone(95,0.1,0.28,'square'))}},
  riser(){this._playSfx('riser',0.78)},
  brake(){
    const now=performance.now();if(now-this._lastBrake<1800)return;this._lastBrake=now;
    this._playSfx('brake',0.58);
  },
  after(ms,fn){const id=setTimeout(()=>{this.timers.delete(id);fn()},ms);this.timers.add(id);return id},
  clearTimers(){for(const id of this.timers)clearTimeout(id);this.timers.clear()},
  stopAll(){this.clearTimers();this.sinden=this.heart=this.radio=false;this.noise(0,0);this._setLoop('heart',0);this._setLoop('radio',0);this._setLoop('rain',0);this.engineMix(0,false);},
  tone(f,d,v=0.1,type='sine'){if(!this.ctx||v<=0)return;const c=this.ctx,o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(v,c.currentTime);g.gain.exponentialRampToValueAtTime(0.001,c.currentTime+d);o.connect(g).connect(this.out);o.start();o.stop(c.currentTime+d)},
  door(){if(!this._playSfx('door',0.92)){for(let i=0;i<9;i++)this.tone(70+Math.random()*120,0.12+i*0.03,0.12,'square')}},
  loop(type,freq){const c=this.ctx,b=c.createBuffer(1,c.sampleRate*2,c.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
    const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=b;s.loop=true;f.type=type;f.frequency.value=freq;g.gain.value=0;s.connect(f).connect(g).connect(this.out);s.start();return g.gain},
  noise(rain,stat){this._rainVol=rain;this._statVol=stat;this._setLoop('rain',Math.min(1,rain*2.6));this._setLoop('radio',Math.min(1,stat*2.4));if(!this.ctx)return;this.rainGain??=this.loop('lowpass',1800);this.staticGain??=this.loop('highpass',2500);this.rainGain.value=rain*0.25;this.staticGain.value=stat*0.25},
  sinden:false,sing:0,heart:false,pulse:0,
  radio:false,cricket:0,beat:0,step:0,customAudio:null,customUrl:null,customPlaying:false,
  setCustomRadio(file){
    if(!file)return;
    if(this.customUrl)URL.revokeObjectURL(this.customUrl);
    this.customUrl=URL.createObjectURL(file);
    if(!this.customAudio){this.customAudio=new Audio();this.customAudio.loop=true;}
    this.customAudio.src=this.customUrl;
    this.customAudio.volume=Math.min(1,settings.volume/100*0.65);
    if(this.ctx&&!this.customNode){
      const src=this.ctx.createMediaElementSource(this.customAudio);
      const bp=this.ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=1450;bp.Q.value=0.75;
      src.connect(bp).connect(this.out);this.customNode=src;
    }
    this.customAudio.play().catch(()=>{});this.customPlaying=true;
  },
  toggleCustomRadio(){
    if(!this.customAudio)return false;
    if(this.customAudio.paused){this.customAudio.play().catch(()=>{});this.customPlaying=true;}
    else{this.customAudio.pause();this.customPlaying=false;}
    return this.customPlaying;
  },
  boom(){
    this._playSfx('boom',0.96);
    if(!this.ctx)return;
    const c=this.ctx,o=c.createOscillator(),g=c.createGain();
    o.type='sine';o.frequency.setValueAtTime(92,c.currentTime);o.frequency.exponentialRampToValueAtTime(28,c.currentTime+1.8);
    g.gain.setValueAtTime(0.55,c.currentTime);g.gain.exponentialRampToValueAtTime(0.001,c.currentTime+2.2);
    o.connect(g).connect(this.out);o.start();o.stop(c.currentTime+2.3);
  },
  scream(){
    this._playSfx('scream',1.0);
    if(!this.ctx)return;
    const c=this.ctx;
    // Layered horror shriek + sub-bass drop
    this.boom();
    for(const f of[640,890,1320]){
      const o=c.createOscillator(),g=c.createGain();
      o.type='sawtooth';o.frequency.setValueAtTime(f,c.currentTime);
      o.frequency.exponentialRampToValueAtTime(f*0.32,c.currentTime+1.1);
      g.gain.setValueAtTime(0.18,c.currentTime);g.gain.exponentialRampToValueAtTime(0.001,c.currentTime+1.15);
      o.connect(g).connect(this.out);o.start();o.stop(c.currentTime+1.2);
    }
  },
  footstep(){this.tone(85+Math.random()*35,0.06,0.06,'triangle');},
  brake(){this.tone(1850+Math.random()*180,0.18,0.035,'sawtooth');},
  ambient(dt){
    // Real MP3 ambient beds (drone malam, jangkrik, hujan, radio statis, detak jantung)
    if(typeof Input!=='undefined'&&Input.playing){
      this._setLoop('drone',this.heart?0.42:0.20);
      this._setLoop('crickets',this._rainVol>0.05?0.06:0.22);
      this._setLoop('heart',this.heart?0.85:0);
      this._setLoop('radio',(this.radio&&!this.customPlaying)?0.36:(this._statVol*2.4));
    }
    if(!this.ctx)return;
    if(this.customAudio)this.customAudio.volume=Math.min(1,settings.volume/100*0.65);
    if(this.sinden&&(this.sing-=dt)<0){this.sing=1.3;const f=[311,330,415,466,440][Math.random()*5|0];this.tone(f,1.6,0.035);this.tone(f*1.03,1.6,0.025,'sawtooth')}
    if(this.heart&&(this.pulse-=dt)<0){this.pulse=0.75;this.tone(55,0.18,0.35);this.after(170,()=>this.tone(48,0.15,0.25))}
    if(!this.rainGain?.value&&(this.cricket-=dt)<0){this.cricket=1.1;for(let i=0;i<3;i++)this.after(i*80,()=>this.tone(4200,0.05,0.025))}
    if(this.radio&&!this.customPlaying&&(this.beat-=dt)<0){this.beat=0.28;const n=[392,440,523,587,523,440,392,330];this.tone(n[this.step%8],0.25,0.04,'triangle');if(this.step%2===0)this.tone(this.step%4?150:90,0.15,0.1);this.step++}
  }
};

// === story.js ===
const CAST={'Bu Ratna':[1,0.85],Penumpang:[0,1],'Suara di radio':[0,0.8],'Mang Soleh':[0,0.95],'Neng Sari':[1,1.2],'Teh Rini':[1,1],Suara:[1,0.6,0.7],'Bu Imas':[1,0.8],'Kang Deden':[0,0.9],'Pak Haji':[0,0.7],'Neng Wulan':[1,1.2],Asep:[0,1.1],Ucup:[0,0.95],Radio:[0,1],'Mang Ujang':[0,0.8],Narasi:[0,0.7],'???':[1,0.7],'Laras':[1,0.75,0.75],Raka:[0,0.8],Dina:[1,1.15],'Ibu Pasar':[1,0.95],Mahasiswa:[0,1.05]};
const Story={
  flags:{spion:false,janji:false},
  lookingMirror(){const overBack=Input.px>=0&&Input.px<120&&Input.py>=0&&Input.py<70;return !overBack&&Input.pitch>0.15&&Input.yaw>0&&Input.yaw<0.8},
  async press(label,limit){
    this.hint=label;let hit=false;
    await this.until(t=>{hit=!!Input.held.interact;return hit||t>=limit});
    this.hint='';return hit;
  },
  canDrive:false,choosing:false,id:0,waits:[],current:null,hint:'',
  tick(dt){for(const w of[...this.waits]){w.t+=dt;if(w.done(w.t)){this.waits.splice(this.waits.indexOf(w),1);w.res()}}},
  until(done){return new Promise(res=>this.waits.push({t:0,done,res}))},
  wait(s){return this.until(t=>t>=s)},
  speak(){
    const c=this.current,s=window.speechSynthesis;if(!c||!s)return;s.cancel();if(settings.voice!=='1')return;
    const [female,pitch,rate=1]=CAST[c.who],u=new SpeechSynthesisUtterance(c.text.replace(/\(.*?\)/g,''));
    const id=s.getVoices().filter(v=>v.lang.startsWith('id'));
    const match=id.find(v=>female?/female|wanita|gadis|damayanti/i.test(v.name):/\bmale|pria|ardi|andika/i.test(v.name));
    u.rate=rate;u.lang='id-ID';if(match||id[0])u.voice=match||id[0];
    u.pitch=match?1:female?pitch+0.15:pitch-0.25;u.volume=settings.volume/100;s.speak(u);
  },
  async say(who,text){
    this.current={who,text};$('talk').hidden=false;$('who').textContent=who;$('line').textContent=text;this.speak();
    // dialog diam sampai pemain menekan E
    $('next').hidden=false;
    let was=!!Input.held.interact;
    await this.until(()=>{const e=!!Input.held.interact,next=e&&!was;was=e;return next});
    Input.held.interact=false;window.speechSynthesis?.cancel();
    this.current=null;$('talk').hidden=true;
  },
  async choose(opts){
    this.choosing=true;$('next').hidden=true;Input.held={};
    $('talk').hidden=false;$('who').textContent='Pilih jawaban';$('line').textContent='';
    let pick=null;
    $('choices').replaceChildren(...opts.map((o,i)=>{const b=document.createElement('button');b.textContent=`${i+1}. ${o}`;b.onclick=()=>pick=i;return b}));
    await this.until(()=>pick!==null);
    $('choices').replaceChildren();this.choosing=false;return opts[pick];
  },
  async stopAt(look,label,far=110,n=1,keep=false){
    const edge=keep?-6:8;
    this.canDrive=true;World.spawn(look,far,n);
    await this.until(()=>{
      const t=World.target.position;if(t.z>30)t.z=-90;
      const near=t.z>-14&&t.z<edge,stopped=Math.abs(World.speed)<0.5;
      this.hint=`${Math.max(0,Math.round(-t.z))} m`+(near?(stopped?'\nTekan E':'\nRem!'):t.z>=edge?'\nKelewatan, mundur!':'');
      return this.abort?.()||near&&stopped&&Input.held.interact;
    });
    this.canDrive=false;this.hint='';if(!keep)World.spawn(null);Sound.door();
  },
  money:null,
  reset(){
    this.id++;this.money=null;this.waits=[];this.canDrive=false;this.choosing=false;this.current=null;Sound.radio=false;
    $('choices').replaceChildren();$('talk').hidden=true;$('mirror').hidden=true;
    this.flags={spion:false,janji:false};this.running=this.walking=this.engineOff=false;this.abort=null;paint();document.body.classList.remove('quake');Sound.stopAll();
  },
  async act1(from=1){
    if(typeof unlockSkip==='function')unlockSkip();
    if(document.getElementById('nightCard')?.hidden)showNightCard(5,'');await this.wait(1.9);
    this.reset();World.setTheme('gunung');
    if(from>1){
      World.noGarage();
      if(from===2){this.hint='23:30';return this.act2()}
      World.weather(true);Sound.noise(0.25,0);World.board('parka',true);World.turnAhead(15);this.hint='01:55';return this.act3();
    }
    this.hint='22:00 Garasi rumah';
    await this.wait(2);
    Sound.click();
    await this.say('Dina','Mas, jangan pulang kemaleman ya. Besok Adit ada ujian di sekolah. Kopi di termos udah aku taruh di kolong kursi.');
    await this.say('Dina','Hati-hati kalau narik lewat tikungan atas, katanya kabutnya lagi tebal.');
    await this.say('Raka',await this.choose(['Siap Bu, doain lancar ya.','Aman, paling jam 12 udah sampai rumah.']));
    await this.say('Raka','Oke... cari rezeki dulu buat cicilan. Bismillah.');
    await this.stopAt(0xa0406a,'Jemput penumpang');
    World.board(0xa0406a);Sound.radio=true;
    await this.say('Ibu Pasar','Aduh, Mang Raka! Untung masih lewat. Kaki Ibu udah pegal nunggu dari tadi.');
    await this.say('Raka','Biasa, Bu, lembur. Dari pasar masih ramai, Bu?');
    await this.say('Ibu Pasar','Ramai apanya, Mang. Sepi, pembeli pada ngirit. Harga cabai naik lagi, bingung Ibu jualannya. Eh, nanti turunin di depan gang Mawar aja ya, Mang.');
    await this.say('Raka','Siap, Bu.');
    await this.stopAt('sign','Gang Mawar');
    await this.say('Ibu Pasar','Ini uangnya, Mang. Kembaliannya ambil aja buat beli kopi. Hati-hati ya, Mang, udah mulai dingin udaranya.');
    World.board(null);Sound.door();
    await this.stopAt(0x2f6fb0,'Jemput penumpang');
    World.board(0x2f6fb0);
    await this.say('Mahasiswa','Bang, ke kosan dekat gerbang atas ya.');
    await this.say('Raka','Oke, Mas. Baru kelar nugas?');
    this.canDrive=true;
    await this.say('Mahasiswa','Iya, Bang, revisi terus. Bang, tumben masih narik jam segini? Sepi banget nih jalan.');
    await this.say('Raka','Ya namanya juga nyari makan, Mas. Jam segini justru gak ada saingan.');
    await this.say('Mahasiswa','Waduh, saya mah gak berani lewat sini sendirian kalau udah lewat jam sebelas. Katanya minggu lalu ada kecelakaan lagi ya, Bang, di dekat pohon beringin?');
    this.canDrive=false;
    await this.say('Raka',await this.choose(['Ah, paling cuma orang ngantuk itu mah.','Gak usah mikirin yang aneh-aneh, Mas.']));
    await this.stopAt('sign','Gerbang atas');
    await this.say('Mahasiswa','Iya juga sih, Bang. Yaudah, kiri di depan situ aja, Bang. Makasih ya.');
    World.board(null);Sound.door();
    this.canDrive=true;this.hint='23:30';
    await this.wait(5);await this.act2();
  },
  async act2(){
    World.weather(true);Sound.noise(0.12,0);this.canDrive=true;await this.wait(6);
    Sound.radio=false;Sound.noise(0.12,0.18);await this.wait(2);Sound.noise(0.12,0.05);
    await this.say('Raka','Loh, sinyalnya hilang? Gangguan cuaca kali ya...');
    if(await this.press('Tekan E: matikan radio',7)){Sound.noise(0.12,0);const sid=this.id;this.until(t=>t>=30).then(()=>{if(this.id===sid)Sound.sinden=true})}
    await this.wait(5);Sound.tone(1400,0.4,0.2);
    await this.say('???','Jemput di sini. Halte pohon beringin.');
    await this.say('Raka','Lah, ini siapa? Gak ada namanya... Tapi yaudahlah, lumayan kalau ada penumpang.');
    Sound.noise(0.25,Sound.staticGain.value);
    await this.stopAt('halte','Halte beringin');
    await this.say('Raka','Neng... yang minta dijemput?');
    World.board('parka');
    await this.say('Laras','Jalan aja, Pak. Nanti saya bilang kalau sudah dekat.');
    await this.say('Raka','Oh, iya, Neng.');
    this.canDrive=true;
    if(await this.press('Tekan E: basa-basi',30)){
      const o=['Dari Bandung, Neng? Atau baru turun dari bus?','Hujannya deres ya, Neng. Nanti saya anter sampai depan rumah.'];
      const pick=await this.choose(o);this.flags.janji=pick===o[1];
      await this.say('Raka',pick);await this.wait(3);
      await this.say('Raka','Mungkin lagi capek...');await this.wait(6);
    }
    for(let i=0;i<2;i++){Sound.door();await this.wait(1.2)}
    World.board('parka',true);
    this.hint='Cek spion? (lihat ke atas)';
    await this.until(t=>{
      const look=this.lookingMirror();
      if(look){this.flags.spion=true;$('mirror').hidden=false;Sound.tone(900,1.2,0.2,'sawtooth')}
      return look||t>10;
    });
    this.hint='';Sound.heart=true;
    if(this.flags.spion){await this.wait(2);$('mirror').hidden=true;await this.say('Raka','Muka itu... foto dari Bu Ratna. Laras?!')}
    await this.say('Raka','Neng... masih jauh? Di depan itu udah hutan, gak ada perkampungan.');
    World.turnAhead(70);
    await this.say('Laras','Belokan depan. Yang ada pohon tumbang.');
    await this.say('Raka','Hah? Di situ kan Tikungan Maut, Neng! Gak ada rumah di situ!');
    await this.say('Laras','Di bawah sana, Pak.');
    if(!this.flags.spion)await this.say('Raka','Saya kenal suara ini. Laras... iya, kan?');
    await this.say('Raka','Anjir... jangan lihat spion, Raka. Jangan lihat spion... gas terus!');
    this.hint='01:55';await this.wait(5);await this.act3();
  }
};
addEventListener('keydown',e=>{if(Story.choosing&&Input.playing){const b=$('choices').children[{Digit1:0,Digit2:1}[e.code]];b?.click()}});


// Layar hitam sinematik "MALAM KE-<no>" saat pembukaan & tiap ganti malam
let nightCardTimer=null,nightCardHideTimer=null;
function showNightCard(num,sub=''){
  const el=document.getElementById('nightCard');
  if(!el)return;
  clearTimeout(nightCardTimer);clearTimeout(nightCardHideTimer);
  document.getElementById('ncTitle').textContent='MALAM KE-'+num;
  const subEl=document.getElementById('ncSub');
  if(subEl){subEl.textContent='';subEl.hidden=true;}
  el.hidden=false;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');
  if(Sound.boom)Sound.boom();
  nightCardTimer=setTimeout(()=>{
    el.classList.remove('show');
    nightCardHideTimer=setTimeout(()=>{el.hidden=true},750);
  },2500);
}

// === effects.js (Animated Blood, Drip, Glitch & 3D Jumpscare VFX — NO static 2D cartoons) ===
const fx=document.getElementById('fx'),F=fx.getContext('2d');
let fxRAF=0,fxStart=0,fxKind='',fxDrops=[],fxSlashes=[];

function stopFxAnim(){
  if(fxRAF){cancelAnimationFrame(fxRAF);fxRAF=0;}
  document.body.classList.remove('blood-flash');
}

function seedBlood(W,H,count=38){
  fxDrops=[];
  for(let i=0;i<count;i++){
    const edge=Math.random();
    const x=edge<0.35?Math.random()*W*0.32:(edge<0.7?W*(0.68+Math.random()*0.32):Math.random()*W);
    const y=Math.random()*H*0.58;
    fxDrops.push({
      x,y,
      r:3+Math.random()*16,
      vy:28+Math.random()*115,
      len:10+Math.random()*44,
      delay:Math.random()*0.35,
      dark:Math.random()>0.45
    });
  }
}

function seedSlashes(W,H){
  fxSlashes=[];
  for(let i=0;i<4;i++){
    fxSlashes.push({
      x0:W*(0.14+i*0.17)+Math.random()*28,
      y0:-20,
      x1:W*(0.30+i*0.16)+Math.random()*40,
      y1:H*(0.72+Math.random()*0.26),
      delay:i*0.065,
      w:10+Math.random()*10
    });
  }
}

function renderFxFrame(now){
  const t=(now-fxStart)/1000;
  const dpr=Math.min(devicePixelRatio||1,2),W=innerWidth,H=innerHeight,u=Math.min(W,H),x=W/2,y=H/2;
  if(fx.width!==Math.round(W*dpr)||fx.height!==Math.round(H*dpr)){fx.width=Math.round(W*dpr);fx.height=Math.round(H*dpr);}
  F.setTransform(dpr,0,0,dpr,0,0);
  F.clearRect(0,0,W,H);

  // Dynamic strobe & red horror vignette
  if(fxKind==='muka'||fxKind==='kaki'||fxKind==='tangan'||fxKind==='kuku'){
    const strobe=Math.sin(t*46)>0.35?0.22:0.06;
    const vg=F.createRadialGradient(x,y,u*0.12,x,y,u*0.72);
    vg.addColorStop(0,'rgba(0,0,0,0)');
    vg.addColorStop(0.55,`rgba(128,6,12,${0.26+strobe})`);
    vg.addColorStop(1,`rgba(38,0,2,${0.86+strobe*0.4})`);
    F.fillStyle=vg;F.fillRect(0,0,W,H);

    // Animated arterial blood spray & dripping rivulets running down glass
    for(const b of fxDrops){
      if(t<b.delay)continue;
      const dt=t-b.delay;
      const curY=b.y+dt*b.vy;
      const streak=Math.min(H*0.55,b.len+dt*b.vy*0.85);
      const grad=F.createLinearGradient(b.x,curY-streak,b.x,curY+b.r);
      grad.addColorStop(0,'rgba(68,2,6,0.0)');
      grad.addColorStop(0.45,b.dark?'rgba(95,4,8,0.82)':'rgba(168,12,18,0.85)');
      grad.addColorStop(1,b.dark?'rgba(130,6,10,0.96)':'rgba(214,18,24,0.96)');
      F.fillStyle=grad;
      F.beginPath();
      F.ellipse(b.x,curY,b.r*0.55,b.r*1.15,0,0,Math.PI*2);
      F.fill();
      F.fillRect(b.x-b.r*0.28,curY-streak,b.r*0.56,streak);
      // Specular wet sheen
      F.fillStyle='rgba(255,190,190,0.22)';
      F.beginPath();
      F.ellipse(b.x-b.r*0.15,curY-b.r*0.35,b.r*0.16,b.r*0.32,-0.25,0,Math.PI*2);
      F.fill();
    }

    // Animated CRT/VHS horizontal glitch tears
    for(let g=0;g<5;g++){
      if(Math.sin(t*55+g*3.1)>0.42){
        const gy=((Math.sin(t*31+g*1.9)*0.5+0.5)*H)|0;
        const gh=3+((g*7)%14);
        F.fillStyle=g%2?'rgba(255,28,28,0.26)':'rgba(240,248,255,0.16)';
        F.fillRect(0,gy,W,gh);
      }
    }

    // Animated claw scratch tears for 'kuku'
    if(fxKind==='kuku'){
      for(const s of fxSlashes){
        if(t<s.delay)continue;
        const p=Math.min(1,(t-s.delay)/0.22);
        const ex=s.x0+(s.x1-s.x0)*p,ey=s.y0+(s.y1-s.y0)*p;
        F.strokeStyle='rgba(12,0,2,0.92)';F.lineWidth=s.w;F.lineCap='round';
        F.beginPath();F.moveTo(s.x0,s.y0);F.lineTo(ex,ey);F.stroke();
        F.strokeStyle='rgba(220,22,28,0.88)';F.lineWidth=s.w*0.42;
        F.beginPath();F.moveTo(s.x0+2,s.y0);F.lineTo(ex+2,ey);F.stroke();
        F.strokeStyle='rgba(255,220,220,0.55)';F.lineWidth=1.5;
        F.beginPath();F.moveTo(s.x0-3,s.y0);F.lineTo(ex-3,ey);F.stroke();
      }
    }
    fxRAF=requestAnimationFrame(renderFxFrame);
  }
}

function paint(kind){
  stopFxAnim();
  if(!kind){fx.hidden=true;fxKind='';return;}
  fx.hidden=false;fx.className='';void fx.offsetWidth;
  fxKind=kind;
  const dpr=Math.min(devicePixelRatio||1,2),W=innerWidth,H=innerHeight,u=Math.min(W,H),x=W/2,y=H/2;
  fx.width=Math.round(W*dpr);fx.height=Math.round(H*dpr);F.setTransform(dpr,0,0,dpr,0,0);
  const fill=c=>{F.fillStyle=c;F.fillRect(0,0,W,H)};
  const oval=(a,b,rx,ry,c)=>{F.fillStyle=c;F.beginPath();F.ellipse(a,b,rx,ry,0,0,7);F.fill()};
  const line=(pts,w,c)=>{F.strokeStyle=c;F.lineWidth=w;F.lineCap=F.lineJoin='round';F.beginPath();pts.forEach(([a,b],i)=>i?F.lineTo(a,b):F.moveTo(a,b));F.stroke()};

  if(kind==='muka'||kind==='kaki'||kind==='tangan'){
    // Launch real 3D animated entity + live dripping blood/glitch overlay + strong screen shake!
    if(World&&World.jumpscare3D){World.jumpscare3D(kind,1.8);}
    if(World&&World.shake){World.shake(kind==='muka'?3.6:2.8);}
    document.body.classList.add('blood-flash');
    fxStart=performance.now();
    seedBlood(W,H,kind==='muka'?46:34);
    fxRAF=requestAnimationFrame(renderFxFrame);
  }else if(kind==='kuku'){
    if(World&&World.shake){World.shake(2.2);}
    document.body.classList.add('blood-flash');
    fxStart=performance.now();
    seedBlood(W,H,16);
    seedSlashes(W,H);
    fxRAF=requestAnimationFrame(renderFxFrame);
    // Cepat hilang agar tidak menghalangi pandangan pemain saat spam SPASI
    setTimeout(()=>{if(fxKind==='kuku'){stopFxAnim();fx.hidden=true;fxKind='';}},950);
  }else if(kind==='senter'){
    const g=F.createRadialGradient(x,y,u*.1,x,y,u*.45);g.addColorStop(0,'#0000');g.addColorStop(1,'#000');fill(g);
  }else if(kind==='warung'||kind==='pagi'){
    fill(kind==='warung'?'#5a3a18':'#8a9a8c');
    F.fillStyle='#2e1d0c';F.fillRect(0,H*.7,W,H*.3);
    oval(x,H*.28,u*.16,u*.16,'#eee6d0');
    if(kind==='warung'){line([[x,H*.28],[x+u*.06,H*.28-u*.035]],u*.018,'#111');line([[x,H*.28],[x+u*.13,H*.28]],u*.009,'#111')}
  }else{
    fill('#000');F.fillStyle='#c01822';F.textAlign='center';F.font=`bold ${Math.min(W/18,32)}px sans-serif`;F.fillText(kind,x,y);
  }
}

// === act3.js ===
Object.assign(Sound,{
  crash(){this.door();for(let i=0;i<20;i++)this.after(i*25,()=>this.tone(2000+Math.random()*5000,0.15,0.1,'square'))},
  horn(){if(!this._playSfx('horn',0.95)){this.tone(370,2.5,0.18,'square');this.tone(466,2.5,0.18,'square')}}
});
Object.assign(Story,{
  async mash(n,limit){
    let c=0,was=true;
    await this.until(t=>{const d=!!Input.held.engine;if(d&&!was){c++;Sound.crank()}was=d;this.hint=`Spam SPASI / Mesin! ${c}/${n}`;return c>=n||t>=limit});
    this.hint='';
  },
  async hold(label,sec){
    let start=null;this.hint=label;
    await this.until(t=>{if(!Input.held.interact)start=null;else start??=t;return start!==null&&t-start>=sec});this.hint='';
  },
  async finish(key,title){
    try{const g=new Set(JSON.parse(localStorage.getItem('tt-endings'))||[]);g.add(key);localStorage.setItem('tt-endings',JSON.stringify([...g]))}catch(e){}if(typeof unlockSkip==='function')unlockSkip()
    Sound.noise(0,0);Sound.heart=Sound.sinden=false;this.running=false;paint(title);
    await this.wait(4);await this.choose(['Kembali ke menu']);
    paint();Input.playing=false;$('hud').hidden=true;$('quit').click();
  },
  async act3(){
    this.canDrive=false;this.engineOff=true;World.power(false);Sound.radio=Sound.sinden=Sound.heart=false;
    this.hint='01:58';await this.wait(3);
    await this.say('Raka','Waduh! Kenapa mati segala sih ini?! Ayolah, nyala, nyala!');
    Sound.click();await this.say('Raka','Sial, HP jatuh!');
    await this.hold('Tahan E: ambil HP',2);
    Input.yaw=0;Input.pitch=-0.7;await this.wait(1.5);
    paint('kaki');Sound.scream();await this.wait(1.8);paint();Input.pitch=0;
    await this.say('Raka','ASTAGHFIRULLAH! APAAN ITU?!');
    Sound.heart=true;
    await this.mash(8,7);
    await this.say('Raka','Nyala dong! Ayo nyala!');
    await this.say('Laras','Hihihi... Kenapa gak jalan lagi, Pak...?');
    Sound.crash();document.body.classList.add('quake');paint('kuku');
    await this.mash(10,6);document.body.classList.remove('quake');
    if(this.flags.janji&&!this.flags.spion){
      const c=await this.choose(['Kabur!','Tepati janji: turun cari dia']);
      if(c!=='Kabur!')return this.secret();
    }
    await this.say('Raka','BODO AMAT! KELUAR!');
    paint();Sound.door();await this.escape();
  },
  async escape(){
    World.foot(true);Input.yaw=Input.pitch=0;this.running=true;
    let ran=0,prev=0,horn=false,back=false;
    await this.until(t=>{
      if(Input.held.run)ran+=t-prev;prev=t;
      this.hint='Tahan SHIFT / Lari!\nJANGAN MENOLEH!';
      if(!horn&&ran>6){horn=true;this.engineOff=false;Sound.horn()}
      back=Math.abs(Input.yaw)>2.1;return back||ran>=16;
    });
    this.hint='';this.running=false;this.engineOff=true;
    if(back){
      paint('muka');Sound.scream();Sound.crash();
      await this.say('Raka','AARGH!');await this.wait(1);
      return this.finish('bad','GAME OVER: TARIKAN TERAKHIR');
    }
    Sound.horn();await this.wait(1.5);Sound.crash();paint(' ');await this.wait(3);
    paint('warung');Sound.heart=false;Sound.noise(0,0);
    await this.say('Mang Ujang','Kang Raka?! Akang... lolos dari dia?');
    await this.say('Raka','Laras, Mang. Angkot saya jalan sendiri masuk jurang.');
    await this.say('Mang Ujang','Berarti dia udah dapat angkotnya.');
    await this.say('Raka','Maksudnya, Mang?');
    await this.say('Mang Ujang','Malam Laras jatuh, yang narik angkot itu Bapakmu. Dia dengar teriakan, tapi takut, jadi terus jalan.');
    await this.say('Raka','Bapak bilangnya cuma berhenti narik...');
    await this.say('Mang Ujang','Empat puluh hari kemudian dia balik ke tikungan itu, malam-malam, bawa angkot kosong. Paginya angkotnya ada. Bapakmu nggak.');
    for(let i=0;i<6;i++){Sound.tone(i%2?600:800,0.08,0.15);await this.wait(1)}
    await this.say('Narasi','Kalau kau berdiri di halte tua itu lewat tengah malam... jangan pernah menyetop angkot kuning yang lampunya redup.');
    await this.epilogue();
    return this.finish('true','TAMAT: WARUNG KOPI');
  },
  async secret(){
    Sound.heart=false;Sound.door();World.foot(true);paint('senter');this.running=true;
    await this.say('Raka','Saya udah janji, Neng. Saya anter sampai depan rumah.');
    let ran=0,prev=0;
    await this.until(t=>{if(Input.held.run)ran+=t-prev;prev=t;this.hint='Tahan SHIFT / Lari: turun ke jurang';return ran>=10});
    this.running=false;
    await this.hold('Tahan E: ambil ransel biru',2);
    await this.say('Laras','Sudah dekat, Pak...');
    paint('pagi');Sound.noise(0,0);
    await this.say('Raka','Bu, ini ransel anak Ibu. Saya cuma nganterin.');
    await this.say('Bu Ratna','Setahun saya nunggu dia pulang... Terima kasih, Pak.');
    Sound.tone(1400,0.4,0.2);
    await this.say('???','Makasih, Pak. Ongkosnya di kursi belakang.');
    await this.epilogue();
    return this.finish('secret','TAMAT RAHASIA: ANTAR SAMPAI RUMAH');
  }
});

// === malam1.js ===
const rp=n=>'Rp'+n.toLocaleString('id-ID');
const Save={
  get(){try{return JSON.parse(localStorage.getItem('tt-save'))}catch(e){return null}},
  set(v){try{localStorage.setItem('tt-save',JSON.stringify(v))}catch(e){}}
};
Object.assign(Story,{
  fare(n,price=8000){
    this.money+=n*price;Sound.coin();
  },
  bump:'',
  triggerEvent(kind){
    // Tanpa teks bocoran kejadian — cukup efek 3D & suara agar lebih mencekam
    if(kind===0){World.shadowCross();}
    else if(kind===1){Sound.knock();}
    else{World.flickerLamp();Sound.click();}
  },
  async ride(color,label,board=true,n=1,far=250){
    let fired=false,evKind=Math.random()*3|0;
    const prev=this.abort;
    this.canDrive=true;World.spawn(color,far,n);
    const edge=8;
    await this.until(()=>{
      const t=World.target.position;if(t.z>30)t.z=-90;
      if(!fired&&t.z>-far*0.55&&t.z<-20){fired=true;this.triggerEvent(evKind)}
      const near=t.z>-14&&t.z<edge,stopped=Math.abs(World.speed)<0.5;
      this.hint=`${Math.max(0,Math.round(-t.z))} m`+(near?(stopped?'\nTekan E':'\nRem!'):t.z>=edge?'\nKelewatan, mundur!':'');
      return prev?.()||near&&stopped&&Input.held.interact;
    });
    this.bump='';this.hint='';World.spawn(null);Sound.door();
    if(board)World.board(color,false,n);this.canDrive=true;
  },
  async malam1(){
    showNightCard(1,'');await this.wait(2.2);
    this.reset();World.setTheme('kampung');this.money=0;this.hint='Malam 1 · Kampung  22:00';
    await this.wait(2);Sound.click();
    await this.say('Dina','Mas, tukang tagih tadi ke rumah lagi. Katanya minggu depan paling lambat.');
    await this.say('Raka',await this.choose(['Tenang, Mas kejar.','Bilang aja Mas lagi narik.']));
    await this.say('Raka','Lima malam. Harus ketutup.');

    await this.ride(0xeeeeee,'Jemput Pak Haji',true,2);Sound.radio=true;this.canDrive=true;
    await this.say('Pak Haji','Rajin amat, Ka. Bapakmu dulu juga narik di jalur ini.');
    await this.say('Raka','Iya, Pak Haji. Angkotnya juga masih yang itu.');
    await this.say('Pak Haji','Pesan Bapakmu satu: kalau ada yang nyetop di atas jam dua belas, lihat dulu kakinya napak apa nggak.');
    await this.say('Raka','Ah, Pak Haji bisa aja.');
    await this.say('Pak Haji','Saya nggak lagi bercanda.');
    await this.ride('sign','Antar Pak Haji',false);World.board(null);Sound.door();
    this.fare(2);

    await this.ride(0x3fae8a,'Jemput Neng Wulan',true,3);this.canDrive=true;
    await this.say('Neng Wulan','Bang, ngebut dikit ya, saya telat ganti jaga.');
    await this.say('Raka','Siap. Di puskesmas rame, Neng?');
    await this.say('Neng Wulan','Sepi. Cuma setahun lalu pernah rame banget. Ada korban jatuh di tikungan.');
    await this.say('Raka','Selamat?');
    await this.say('Neng Wulan','Tiga hari baru ketemu, Bang.');
    await this.ride('sign','Puskesmas',false);World.board(null);Sound.door();
    this.fare(3);

    await this.ride(0x8a5a2a,'Jemput ronda',true,2);this.canDrive=true;
    await this.say('Asep','Mang, numpang sampai pos. Bayarnya pakai gorengan bisa?');
    await this.say('Ucup','Gorengannya juga udah dia makan, Mang.');
    const o=['Ya udah, gorengan aja.','Uang dong.'];
    const pick=await this.choose(o);await this.say('Raka',pick);
    await this.ride('sign','Pos ronda',false);World.board(null);Sound.door();
    if(pick===o[1])this.fare(2);

    this.canDrive=true;Sound.radio=false;
    await this.say('Radio','...keluarga masih mencari barang milik pendaki yang hilang setahun lalu...');
    await this.ride('sign','Pulang ke rumah',false);
    this.canDrive=false;
    await this.hold('Tahan E: periksa kursi belakang',1.5);
    Sound.tone(220,1.5,0.1);
    await this.say('Raka','Koran basah? Padahal malam ini nggak hujan...');

    const short=Math.max(0,50000-this.money);
    Save.set({night:2,short});
    await this.say('Narasi',`Setoran ${rp(this.money)} dari ${rp(50000)}. ${short?'Kurang '+rp(short)+'.':'Lunas.'} Tersimpan.`);
    return this.next('Lanjut ke Malam 2',()=>this.malam2());
  },
  async epilogue(){
    const s=Save.get();if(!s)return;
    await this.say('Dina',s.short?'Mas... tadi motor Mas dibawa mereka.':'Tukang tagihnya udah nggak bakal ke sini lagi, Mas.');
  }
});

// === malam2.js ===
Object.assign(Story,{
  async knock(n){
    let c=0,was=true,on=false,last=0;
    await this.until(t=>{
      if(t-last>0.18){last=t;on=!on;World.power(on&&Math.random()>0.3)}
      const d=!!Input.held.interact;if(d&&!was){c++;Sound.tone(110,0.1,0.25,'square')}was=d;
      this.hint=`Getok dasbor: pencet E ${c}/${n}`;return c>=n});
    this.hint='';World.power(true);
  },
  async malam2(){
    if(document.getElementById('nightCard')?.hidden)showNightCard(2,'');await this.wait(1.9);
    this.reset();World.setTheme('pasar');this.money=0;this.hint='Malam 2 · Pasar  22:30';
    const carry=Save.get()?.short||0,target=70000+carry;
    await this.wait(2);Sound.click();
    await this.say('Dina','Adit semalam ngigau, Mas. Katanya ada tante basah nyari tas.');
    await this.say('Raka','Ngigau doang itu. Kebanyakan nonton kali.');

    await this.ride(0xb05a8a,'Jemput Bu Imas',true,4);Sound.radio=true;this.canDrive=true;
    await this.say('Bu Imas','Ka, kursi belakangmu kok basah?');
    await this.say('Raka','Bekas payung kali, Bu.');
    await this.say('Bu Imas','Payung nggak bentuknya kayak orang duduk.');
    await this.ride('sign','Antar Bu Imas',false);World.board(null);Sound.door();
    this.fare(4);

    await this.ride(0x3a6a3a,'Jemput Kang Deden',true,5);this.canDrive=true;
    await this.say('Kang Deden','Jangan lewat beringin kalau bisa, Ka. Motor saya mati persis di situ.');
    await this.say('Raka','Jalannya cuma itu, Kang.');
    Sound.radio=false;Sound.knock();await this.knock(10);
    await this.say('Kang Deden','Ka... tadi siapa yang duduk di sebelah saya?');
    await this.say('Raka','Nggak ada siapa-siapa, Kang.');
    await this.ride('sign','Antar Kang Deden',false);World.board(null);Sound.door();
    this.fare(5);

    await this.ride(0x555560,'Jemput bapak bertopi');this.canDrive=true;
    await this.say('Raka','Mau turun di mana, Pak?');
    await this.wait(6);
    await this.say('Raka','Pak?');
    await this.wait(5);
    World.board(null);Sound.tone(65,2,0.4);
    await this.say('Raka','Loh... ke mana orangnya? Pintunya nggak kebuka sama sekali.');
    await this.say('Narasi','Di kursinya ada uang lama yang lembap. Nggak bisa masuk setoran.');
    await this.say('Raka','Tadi beneran ada orang... kan?');

    this.canDrive=true;
    await this.ride('sign','Pulang ke rumah',false);
    this.canDrive=false;
    await this.hold('Tahan E: periksa kolong kursi',1.5);
    Input.pitch=-0.6;
    await this.say('Raka','Gantungan ransel? Ada tulisannya... LARAS.');
    paint('tangan');Sound.scream();await this.wait(1.6);paint();Input.pitch=0;
    await this.say('Raka','ASTAGHFIRULLAH! LEPAS! LEPASIN!');

    const short=Math.max(0,target-this.money);
    Save.set({night:3,short});
    await this.say('Narasi',`Setoran ${rp(this.money)} dari ${rp(target)}. ${short?'Kurang '+rp(short)+'.':'Lunas.'} Tersimpan.`);
    return this.next('Lanjut ke Malam 3',()=>this.malam3());
  },
  async next(label,go){
    // Langsung tampilkan animasi ganti malam tanpa pilihan jawaban, reset posisi di balik layar hitam
    this.canDrive=false;this.hint='';
    Sound.noise(0,0);Sound.radio=false;Sound.heart=false;
    await this.wait(0.5);
    const m=/\d+/.exec(label||'');
    Sound.riser();
    if(m)showNightCard(m[0],'');
    await this.wait(0.65);
    World.reset();
    return go();
  }
});

// === malam3.js ===
Object.assign(Story,{
  async walkTo(label){
    this.walking=true;
    await this.until(()=>{const z=World.target.position.z;this.hint=`${label}: gerakkan analog / WASD (${Math.max(0,Math.round(-z-5))} m)`;return z>-5});
    this.walking=false;this.hint='';
  },
  leave(){World.ghost(null);World.foot(false);World.power(true);Sound.door()},
  async passenger(color,name,line,reply,n,price){
    await this.ride(color,'Jemput penumpang',true,n);this.canDrive=true;
    await this.say(name,line);await this.say('Raka',reply);
    await this.ride('sign','Antar '+name,false);World.board(null);Sound.door();this.fare(n,price);
  },
  async malam3(){
    if(document.getElementById('nightCard')?.hidden)showNightCard(3,'');await this.wait(1.9);
    this.reset();World.setTheme('kuburan');this.money=0;this.hint='Malam 3 · Kuburan  23:00';
    const target=90000+(Save.get()?.short||0);
    await this.wait(2);
    await this.say('Raka','Bensin tinggal setetes. Mampir warung Mang Ujang dulu.');

    await this.stopAt('warung','Warung Mang Ujang',250,1,true);
    World.foot(true);await this.walkTo('Turun ke warung');
    await this.hold('Tahan E: isi bensin botolan',3);
    await this.say('Mang Ujang','Gantungan itu dapat dari mana, Kang?');
    await this.say('Raka','Di angkot. Punya siapa, Mang?');
    await this.say('Mang Ujang','Balikin ke tempatnya. Jangan disimpan.');
    await this.say('Raka','Tempatnya di mana?');
    await this.say('Mang Ujang','Itu yang saya takutkan, Kang. Dia bakal nunjukin sendiri.');
    this.leave();

    await this.passenger(0x9a7a30,'Mang Soleh','Ka, ke terminal bawah. Dagangan saya kemaleman.','Siap, Mang.',5,10000);
    await this.passenger(0x8a3a6a,'Neng Sari','Bang, turunin di depan pabrik ya, sif malam.','Oke, Neng.',5,8000);

    await this.ride(0x6a5acd,'Jemput Teh Rini',true,3);this.canDrive=true;Sound.radio=true;
    await this.wait(6);Sound.radio=false;
    await this.say('Teh Rini','Kang, itu temennya nggak disuruh duduk di dalam? Kasihan gelantungan di pintu.');
    await this.say('Raka','Temen yang mana, Teh?');
    await this.say('Teh Rini','...Saya turun di sini aja.');
    this.canDrive=true;
    await this.until(()=>{const stop=Math.abs(World.speed)<0.5;this.hint='Turunkan Teh Rini di sini: rem!';return stop});
    this.canDrive=false;this.hint='';World.board(null);Sound.door();
    this.fare(3);

    this.canDrive=true;
    await this.stopAt('pohon','Pohon tumbang',250,1,true);
    World.foot(true);World.power(false);await this.walkTo('Dekati pohon');
    for(let i=0;i<3;i++){
      World.ghost(18-i*6);Sound.tone(70,1.5,0.3);
      await this.hold(`Tahan E: geser pohon (${i+1}/3)`,2.5);
    }
    World.ghost(null);World.spawn(null);
    await this.say('Suara','Pak... tas saya...');
    await this.say('Raka','Dompet? Ada KTP-nya... Laras. Asal Bandung.');
    this.leave();
    await this.mash(3,60);
    paint('muka');Sound.scream();await this.wait(1.8);paint();
    await this.say('Raka','ALLAHU AKBAR! Pergi! Pergi!');

    this.canDrive=true;
    await this.ride('sign','Pulang ke rumah',false);
    this.money-=20000;
    const short=Math.max(0,target-this.money);
    Save.set({night:4,short});
    await this.say('Narasi',`Dipotong bensin Rp20.000. Setoran ${rp(this.money)} dari ${rp(target)}. ${short?'Kurang '+rp(short)+'.':'Lunas.'} Tersimpan.`);
    return this.next('Lanjut ke Malam 4',()=>this.malam4());
  }
});

// === malam4.js ===
Object.assign(Story,{
  async spam(label,n){
    let c=0,was=true;this.canDrive=true;
    await this.until(()=>{const d=!!Input.held.interact;if(d&&!was){c++;Sound.tone(150,0.1,0.2,'square')}was=d;this.hint=`${label}: pencet E ${c}/${n}`;return c>=n});
    this.hint='';
  },
  async group(color,line,reply){
    await this.ride(color,'Jemput penumpang',true,5);this.canDrive=true;
    await this.say('Penumpang',line);await this.say('Raka',reply);
    await this.ride('sign','Antar penumpang',false);World.board(null);Sound.door();this.fare(5);
  },
  async malam4(){
    if(document.getElementById('nightCard')?.hidden)showNightCard(4,'');await this.wait(1.9);
    this.reset();World.setTheme('desa');this.money=0;this.hint='Malam 4 · Desa  23:30';
    const target=100000+(Save.get()?.short||0);
    await this.wait(2);Sound.click();
    await this.say('Dina','Mas, ada ibu-ibu nunggu di depan rumah. Namanya Bu Ratna. Nanyain Mas.');
    World.spawn(0x7a6a8a,6);
    await this.say('Bu Ratna',"Anak saya terakhir kirim pesan: 'Aku udah naik angkot kuning, Bu.'");
    await this.say('Raka','Angkot kuning banyak, Bu.');
    await this.say('Bu Ratna','Jalur ini cuma satu yang narik malam. Dulu punya Bapakmu.');
    await this.say('Raka',await this.choose(['Saya bantu cari, Bu.','Maaf, saya nggak tahu apa-apa.']));
    await this.say('Bu Ratna','Bawa fotonya. Namanya Laras.');
    World.spawn(null);

    await this.group(0x8a5a2a,'Mang, ke pasar subuh. Rombongan nih.','Siap, naik aja.');
    World.weather(true);Sound.noise(0.2,0);
    await this.group(0x3a6a8a,'Buru-buru, Bang. Hujannya makin gede.','Pegangan ya.');
    await this.group(0x5a7a4a,'Pulang hajatan, Ka. Turunin di balai desa.','Oke, Pak.');

    await this.spam('Wiper macet',6);
    await this.wait(5);Sound.door();await this.spam('Pintu kebuka sendiri, tutup',5);
    await this.wait(5);
    await this.say('Suara di radio','Aman, paling jam dua belas udah sampai rumah.');
    await this.say('Raka','Itu... suara gue?');
    await this.spam('Matikan radio',3);

    await this.ride('halte','Halte beringin',false);
    World.board(0x222228,false,7,true);Sound.door();
    await this.say('Narasi','Enam kursi terisi sosok diam berpayung. JANGAN LIHAT SPION.');
    for(;;){
      let looked=false,armed=false;
      const t0=performance.now();
      this.abort=()=>{if(!armed&&performance.now()-t0>600)armed=true;if(armed&&this.lookingMirror())looked=true;return looked};
      await this.stopAt('sign','JANGAN LIHAT SPION. Ujung tanjakan',250);
      this.abort=null;
      if(!looked)break;
      paint('muka');Sound.scream();await this.wait(1.8);paint();Input.yaw=Input.pitch=0;
      await this.say('Narasi','Kamu melihat spion. Ulang dari halte terakhir.');
    }
    World.board(null);

    World.board('parka',true);Sound.heart=true;
    await this.say('Laras',"Bapaknya Bapak... nggak berhenti waktu saya teriak.");
    await this.say('Raka','Maksudnya apa? Bapak saya kenapa?!');
    await this.say('Laras','Besok. Jam dua. Jemput saya.');
    paint('muka');Sound.scream();Sound.crash();await this.wait(2);paint(' ');await this.wait(2);
    Sound.heart=false;Sound.noise(0,0);paint();
    // Jangan teleport sebelum animasi Malam 5 muncul!
    await this.say('Raka','Satu malam lagi. Cicilan lunas... terus udah.');

    const short=Math.max(0,target-this.money);
    Save.set({night:5,short});if(typeof unlockSkip==='function')unlockSkip();
    await this.say('Narasi',`Setoran ${rp(this.money)} dari ${rp(target)}. ${short?'Kurang '+rp(short)+'.':'Lunas.'} Tersimpan.`);
    return this.next('Lanjut ke Malam 5',()=>this.act1());
  }
});

// === menu.js ===
const $=id=>document.getElementById(id);
const ENDINGS={bad:'Tarikan Terakhir',true:'Warung Kopi',secret:'Antar Sampai Rumah'};
function hasUnlockedSkip(){
  try{
    if(localStorage.getItem('tt-unlocked-skip')==='1')return true;
    const s=Save.get();if(s&&s.night>=5)return true;
    const e=JSON.parse(localStorage.getItem('tt-endings'))||[];if(e.length>0)return true;
  }catch(e){}
  return false;
}
function syncSkipLock(){
  const unlocked=hasUnlockedSkip();
  const btn=$('skip-btn'),lock=$('skip-lock');
  if(btn){btn.disabled=!unlocked;btn.setAttribute('aria-disabled',unlocked?'false':'true');btn.classList.toggle('is-locked',!unlocked);btn.title=unlocked?'Pilih malam untuk dimainkan':'Terkunci — capai Malam 5 terlebih dahulu'}
  if(lock)lock.hidden=unlocked;
}
function unlockSkip(){try{localStorage.setItem('tt-unlocked-skip','1')}catch(e){}syncSkipLock()}
function show(id){
  syncSkipLock();
  if(id==='skip'){if(!hasUnlockedSkip())return;const s=Save.get();$('cont').hidden=!s;if(s){$('cont').dataset.act={1:0,2:4,3:5,4:6,5:1}[s.night]??1;$('cont').textContent=`Lanjutkan simpanan: Malam ${s.night}${s.short?' (kurang '+rp(s.short)+')':''}`}}
  document.querySelectorAll('.screen').forEach(s=>s.classList.toggle('on',s.id===(id==='menu'&&paused?'pause':id)));
  if(id==='ending'){
    let got=[];try{got=JSON.parse(localStorage.getItem('tt-endings'))||[]}catch(e){}
    $('list').innerHTML=Object.entries(ENDINGS).map(([k,n])=>`<li>${got.includes(k)?n+' (didapat)':'Terkunci'}</li>`).join('');
  }
}
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>show(b.dataset.go));
for(const k of Object.keys(DEFAULTS)){
  $(k).value=settings[k];
  $(k).oninput=()=>{settings[k]=k==='volume'||k==='sens'||k==='bright'?+$(k).value:$(k).value;try{localStorage.setItem('tt-settings',JSON.stringify(settings))}catch(e){}applyMode();applyBrightness()};
}
let osc,gain,paused=false;
function stopEngine(){osc?.stop();osc=null}
function startGame(from=0){
  if(!World){alert('Three.js gagal dimuat. Sambungkan internet lalu muat ulang.');return}
  stopEngine();Sound.init();
  osc=Sound.ctx.createOscillator();gain=Sound.ctx.createGain();const f=Sound.ctx.createBiquadFilter();
  osc.type='sawtooth';f.frequency.value=220;osc.connect(f).connect(gain).connect(Sound.out);osc.start();
  paused=false;show('');$('hud').hidden=false;Input.playing=true;Input.held={};World.reset();(from===6?Story.malam4():from===5?Story.malam3():from===4?Story.malam2():from?Story.act1(from):Story.malam1()).catch(window.showErr);
}
function pause(){
  if(!Input.playing)return;
  paused=true;Input.playing=false;Input.held={};$('hud').hidden=true;
  window.speechSynthesis?.cancel();Sound.pauseLoops();Sound.ctx?.suspend();show('pause');
}
function resume(){paused=false;show('');$('hud').hidden=false;Input.playing=true;Sound.ctx.resume();Story.speak()}
$('start').onclick=()=>startGame();
document.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>startGame(+b.dataset.act));
$('back').onclick=pause;$('resume').onclick=resume;
$('quit').onclick=()=>{paused=false;Input.playing=false;Input.held={};$('hud').hidden=true;window.speechSynthesis?.cancel();Story.reset();Sound.pauseLoops();stopEngine();show('menu')};
addEventListener('keydown',e=>{if(e.code==='Escape'){if(Input.playing)pause();else if(paused)resume()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});

if(document.getElementById('radioFile')){
  document.getElementById('radioFile').addEventListener('change',e=>{
    const f=e.target.files&&e.target.files[0];
    if(!f)return;
    Sound.init();Sound.setCustomRadio(f);
    document.getElementById('radioToggle').textContent='Radio: '+f.name.slice(0,14);
  });
}
if(document.getElementById('radioToggle')){
  document.getElementById('radioToggle').addEventListener('click',()=>{
    Sound.init();
    if(Sound.customAudio){
      const on=Sound.toggleCustomRadio();
      document.getElementById('radioToggle').textContent=on?'Radio: Custom ON':'Radio: Custom OFF';
    }else{
      Sound.radio=!Sound.radio;
      document.getElementById('radioToggle').textContent=Sound.radio?'Radio: Bawaan ON':'Radio: Bawaan';
    }
  });
}
if(document.getElementById('voiceTest')){
  document.getElementById('voiceTest').addEventListener('click',()=>{
    Story.current={who:'Raka',text:'Hati-hati di jalan, malam ini terasa beda.'};
    Story.speak();
  });
}

Assets.load();applyMode();syncSkipLock();
let last=performance.now();
(function loop(t){
  const dt=Math.min((t-last)/1000,0.05)||0;last=t;
  if(World){
    if(Input.playing){
      Story.tick(dt);World.update(dt);Sound.ambient(dt);
      Sound.out.gain.value=settings.volume/100;
      const onFootNow=!!(World.isFoot||Story.running||Story.walking);
      const mp3Eng=Sound.engineMix(World.speed,!Story.engineOff&&!onFootNow);
      if(osc&&gain){osc.frequency.value=40+Math.abs(World.speed)*7;gain.gain.value=(Story.engineOff||onFootNow||mp3Eng)?0:0.08}
      // Mode switching: di dalam angkot vs turun jalan kaki
      const onFoot=!!(World.isFoot||Story.running||Story.walking);
      document.body.classList.toggle('mode-foot',onFoot);
      document.body.classList.toggle('mode-drive',!onFoot);

      // Update speedometer cluster (SVG arc + needle + digital readout)
      const kmh=Math.round(Math.abs(World.speed)*3.6);
      const spVal=document.getElementById('speedoVal');
      const spNeedle=document.getElementById('speedoNeedle');
      const spArc=document.getElementById('speedoArc');
      const spGear=document.getElementById('speedoGear');
      const distUI=document.getElementById('distUI');
      const moneyUI=document.getElementById('moneyUI');
      if(spVal)spVal.textContent=kmh;
      if(spGear)spGear.hidden=!(World.speed<-0.2);
      const ratio=Math.min(1,kmh/100);
      if(spNeedle)spNeedle.setAttribute('transform',`rotate(${-122+ratio*244} 90 92)`);
      if(spArc)spArc.setAttribute('stroke-dashoffset',String(Math.round(285*(1-ratio))));

      // Extract clean distance pill from Story.hint (without showing raw km/j or setoran text)
      const dm=/(\d+\s*m)/.exec(Story.hint||'');
      if(distUI){distUI.hidden=!dm||onFoot;if(dm)distUI.textContent=dm[1];}
      if(moneyUI){moneyUI.hidden=(Story.money===null)||onFoot;if(Story.money!==null)moneyUI.textContent=rp(Story.money);}

      // Show only non-distance action prompt inside #info
      const cleanHint=(Story.hint||'').split('\n').filter(l=>l.trim()&&!/^\d+\s*m$/i.test(l.trim())&&!/^Malam \d+/i.test(l.trim())).join('\n');
      $('info').textContent=cleanHint;

      // Context-sensitive E & Mesin buttons — visible ONLY when actually needed!
      const talkOpen=!$('talk').hidden;
      const needE=talkOpen||/\bE\b/i.test(Story.hint||'')||/Tekan E/i.test(Story.hint||'');
      const needMesin=!!Story.engineOff||/SPASI|Mesin/i.test(Story.hint||'');
      const btnE=document.querySelector('#touch [data-a="interact"]');
      const btnM=document.querySelector('#touch [data-a="engine"]');
      if(btnE){btnE.classList.toggle('is-hidden',!needE);btnE.classList.toggle('is-needed',needE&&!talkOpen);}
      if(btnM){btnM.classList.toggle('is-hidden',onFoot||!needMesin);btnM.classList.toggle('is-needed',!onFoot&&needMesin);}
    }else World.update(0);
  }
  requestAnimationFrame(loop);
})(last);


// === Speedometer ticks & Analog Joystick (on-foot) ===
(function initCustomHud(){
  const tg=document.getElementById('speedoTicks');
  if(tg){
    let s='';
    for(let i=0;i<=10;i++){
      const a=(-122+i*24.4-90)*Math.PI/180;
      const x1=90+Math.cos(a)*54,y1=92+Math.sin(a)*54;
      const x2=90+Math.cos(a)*61,y2=92+Math.sin(a)*61;
      const col=i>=8?'#ef4444':(i%2===0?'#e2e8f0':'rgba(226,232,240,0.45)');
      s+=`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-width="${i%2===0?2.4:1.4}" stroke-linecap="round"/>`;
    }
    tg.innerHTML=s;
  }
  const joy=document.getElementById('joystick'),base=document.getElementById('joyBase'),knob=document.getElementById('joyKnob');
  if(!joy||!base||!knob)return;
  let activeId=null;
  const maxR=34;
  if(typeof Input!=='undefined'){Input.joyX=0;Input.joyY=0;}
  function resetJoy(){
    activeId=null;knob.style.transform='translate(0px,0px)';
    if(typeof Input!=='undefined'){
      Input.joyX=0;Input.joyY=0;
      if(Input.held)Input.held.left=Input.held.right=Input.held.gas=Input.held.brake=false;
    }
  }
  function updateJoy(cx,cy){
    const r=base.getBoundingClientRect();
    let dx=cx-(r.left+r.width/2),dy=cy-(r.top+r.height/2);
    const dist=Math.hypot(dx,dy);
    if(dist>maxR){dx=dx/dist*maxR;dy=dy/dist*maxR;}
    knob.style.transform=`translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px)`;
    if(typeof Input!=='undefined'){
      Input.joyX=dx/maxR;
      Input.joyY=dy/maxR;
      if(Input.held){
        Input.held.left=dx<-8;
        Input.held.right=dx>8;
        Input.held.gas=dy<-8;
        Input.held.brake=dy>8;
      }
    }
  }
  joy.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();activeId=e.pointerId;joy.setPointerCapture?.(e.pointerId);updateJoy(e.clientX,e.clientY);});
  joy.addEventListener('pointermove',e=>{if(activeId!==e.pointerId)return;e.preventDefault();e.stopPropagation();updateJoy(e.clientX,e.clientY);});
  joy.addEventListener('pointerup',e=>{if(activeId===e.pointerId)resetJoy();});
  joy.addEventListener('pointercancel',resetJoy);
  joy.addEventListener('touchstart',e=>{e.preventDefault();e.stopPropagation();const t=e.changedTouches[0];if(t)updateJoy(t.clientX,t.clientY);},{passive:false});
  joy.addEventListener('touchmove',e=>{e.preventDefault();e.stopPropagation();const t=e.changedTouches[0];if(t)updateJoy(t.clientX,t.clientY);},{passive:false});
  joy.addEventListener('touchend',e=>{e.preventDefault();resetJoy();},{passive:false});
  joy.addEventListener('touchcancel',resetJoy,{passive:false});
})();