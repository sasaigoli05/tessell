
import {inventory,shuffle,dirs,edges,validate,solve} from './engine.js';
import config from './firebase-config.js';

const $=id=>document.getElementById(id);
const msg=s=>$('message').textContent=s;

let unsubscribe=null, presenceOff=null, disconnectOp=null,
    heartbeat=null, pendingPublish=null, leaving=false, lastGame=null;

const TTL=86400000, MAX_GAME=1800000;

let mode='original',face='cool',tiles=[],bag=[],selected=null,
    room=null,uid=null,db,api,state,round=-1,zoom=1,drag=null,started=0;

const S=28;
let metrics={moves:0,shifts:0,draws:0};

function page(id){
    for(let x of ['home','lobby','game','gallery'])
        $(x).hidden=x!==id;
}

function center(x,y){
    return mode==='original'
        ? [x*2*S,y*2*S]
        : [Math.sqrt(3)*S*(x+y/2),1.5*S*y];
}

function points(){
    return mode==='original'
        ? [[-S,-S],[S,-S],[S,S],[-S,S]]
        : Array.from({length:6},(_,i)=>[
            S*Math.cos((i*60-30)*Math.PI/180),
            S*Math.sin((i*60-30)*Math.PI/180)
        ]);
}

function art(t,f=face,guides=$('guides').checked){
    let p=points(),s=edges(t,f);

    let pal=f==='cool'
        ? ['#245b72','#579b9d','#a9c9c5']
        : ['#984c38','#cb8c46','#e6c17d'];

    let base=f==='cool'?'#e8eee0':'#f4e4c7';

    let a=`<polygon points="${p.map(q=>q.join(',')).join(' ')}" fill="${base}"/>`;

    for(let i=0;i<p.length;i++){
        let u=p[i],v=p[(i+1)%p.length];
        let mx=(u[0]+v[0])/2,my=(u[1]+v[1])/2;
        let c=pal['ABC'.indexOf(s[i])];

        a+=`<path d="M${u} L${v} Q${mx*.45},${my*.45} 0,0 Q${mx*.45},${my*.45} ${u}Z" fill="${c}"/>`;

        a+=`<path d="M${mx},${my} Q${-my*.22},${mx*.22} 0,0" stroke="${base}" stroke-width="1.4" fill="none"/>`;

        if(f==='warm'){
            a+=`<ellipse cx="${mx*.63}" cy="${my*.63}" rx="3" ry="3" fill="${base}"/>`;
        }else{
            a+=`<path d="M${mx*.8},${my*.8} Q${mx*.35-my*.18},${my*.35+mx*.18} 0,0" stroke="${base}" fill="none"/>`;
        }

        if(guides){
            a+=`<text x="${mx*.83}" y="${my*.83+3}" text-anchor="middle" font-size="8" fill="#fff" stroke="#263e36" stroke-width=".2">${s[i]}</text>`;
        }
    }

    return a+`<circle r="4" fill="${base}"/>`;
}

function render(){
    let v=validate(mode,tiles,face),b=$('board');

    b.setAttribute('viewBox',
        `${-360/zoom} ${-260/zoom} ${720/zoom} ${520/zoom}`);

    let cells='';

    for(let x=-12;x<=12;x++){
        for(let y=-12;y<=12;y++){
            let [a,c]=center(x,y);

            cells+=`<g transform="translate(${a} ${c})" data-cell="${x},${y}"><polygon points="${points().map(p=>p.join(',')).join(' ')}" fill="#f3f0e7" stroke="#d9d7ca" stroke-width=".7"/></g>`;
        }
    }

    b.innerHTML=cells+tiles.filter(t=>t.x!=null).map(t=>{
        let [x,y]=center(t.x,t.y);

        let stroke=v.bad.has(t.id)
            ? '#c63e36'
            : selected===t.id
            ? '#ad792d'
            : $('guides').checked&&v.unsupported.has(t.id)
            ? '#c69c67'
            : '#ffffff';

        return `<g data-tile="${t.id}" transform="translate(${x} ${y})">${art(t)}<polygon points="${points().map(p=>p.join(',')).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${selected===t.id||v.bad.has(t.id)?3:1}"/></g>`;
    }).join('');

    $('rack').innerHTML=tiles.filter(t=>t.x==null).map(t=>
        `<svg data-tile="${t.id}" class="${selected===t.id?'selected':''}" viewBox="-30 -30 60 60">${art(t)}</svg>`
    ).join('');

    const remaining=room
        ? (state?.bag?.length||0)
        : bag.length;

    const playerCount=room
        ? Object.keys(state?.players||{}).length
        : 1;

    const finalRace=remaining<playerCount;

    $('stats').textContent=
        `${v.placed}/${tiles.length} placed · ${remaining} in bag`;

    $('validity').textContent=v.valid
        ? (finalRace?'Ready to tessellate!':'Ready to morph!')
        : `${v.bad.size} mismatched · ${v.unsupported.size} unsupported · ${v.leaves} endpoints`;

    $('call').textContent=finalRace
        ? 'TESSELLATE!'
        : 'MORPH!';

    $('call').disabled=!v.valid;
    $('solve').hidden=!!room;

    $('shift').disabled=selected===null||
        (room
            ? remaining<Math.max(2,playerCount)
            : remaining<2);
}

function select(id){
    selected=id;
    render();
}

function move(x,y){
    let t=tiles.find(t=>t.id===selected);

    if(!t||tiles.some(u=>u.id!==t.id&&u.x===x&&u.y===y))
        return;

    if(t.x!=null)metrics.moves++;

    t.x=x;
    t.y=y;
    selected=null;
    changed();
}

function changed(){
    render();
    if(room)publish();
}

$('board').addEventListener('pointerdown',e=>{
    let t=e.target.closest('[data-tile]');

    if(t){
        selected=+t.dataset.tile;
        drag={id:selected,x:e.clientX,y:e.clientY};
        $('board').setPointerCapture(e.pointerId);
        render();
    }else{
        let c=e.target.closest('[data-cell]');
        if(c)move(...c.dataset.cell.split(',').map(Number));
    }
});

$('board').addEventListener('pointerup',e=>{
    if(!drag)return;

    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>8){
        let el=document.elementFromPoint(e.clientX,e.clientY);
        let c=el?.closest('[data-cell]');
        if(c)move(...c.dataset.cell.split(',').map(Number));
    }

    drag=null;
});

$('rack').onclick=e=>{
    let t=e.target.closest('[data-tile]');

    if(t){
        select(+t.dataset.tile);
    }else{
        let u=tiles.find(t=>t.id===selected);

        if(u){
            delete u.x;
            delete u.y;
            changed();
        }
    }
};

$('rotate').onclick=()=>{
    let t=tiles.find(t=>t.id===selected);

    if(t){
        t.r=((t.r||0)+1)%dirs[mode].length;
        changed();
    }
};

document.addEventListener('keydown',e=>{
    if(e.key.toLowerCase()==='r'&&
        !['INPUT','SELECT'].includes(document.activeElement.tagName)){
        $('rotate').click();
    }
});

$('guides').onchange=render;

$('plus').onclick=()=>{
    zoom=Math.min(2,zoom+.2);
    render();
};

$('minus').onclick=()=>{
    zoom=Math.max(.4,zoom-.2);
    render();
};

$('clear').onclick=()=>{
    tiles.forEach(t=>{
        delete t.x;
        delete t.y;
    });
    changed();
};

$('solve').onclick=()=>{
    let a=solve(mode,tiles,face);

    if(a){
        tiles=a;
        changed();
    }else{
        msg('No solution found within the bounded search. Try another shape or shift.');
    }
};

for(let b of document.querySelectorAll('[data-mode]')){
    b.onclick=()=>{
        mode=b.dataset.mode;

        document.querySelectorAll('[data-mode]').forEach(x=>
            x.classList.toggle('active',x===b)
        );
    };
}

function begin(){
    page('game');

    $('title').textContent=mode==='original'
        ? 'Original'
        : 'Hive';

    started=Date.now();
    metrics={moves:0,shifts:0,draws:0};
    render();
}

$('solo').onclick=()=>{
    if(room)return;

    face=$('face').value;
    bag=shuffle(inventory(mode)).slice(0,24);
    tiles=bag.splice(0,8);
    selected=null;
    round=-1;
    begin();
};

function gallery(players){
    page('gallery');
    $('artworks').replaceChildren();

    for(let p of Object.values(players)){
        let a=document.createElement('article');
        let h=document.createElement('h2');

        h.textContent=p.name;
        a.append(h);

        let ts=(p.board||[]).filter(t=>t.x!=null);
        let coords=ts.map(t=>center(t.x,t.y));
        let xs=coords.map(c=>c[0]);
        let ys=coords.map(c=>c[1]);

        let svg=document.createElementNS(
            'http://www.w3.org/2000/svg','svg'
        );

        svg.setAttribute('xmlns','http://www.w3.org/2000/svg');

        svg.setAttribute('viewBox',ts.length
            ? `${Math.min(...xs)-32} ${Math.min(...ys)-32} ${Math.max(...xs)-Math.min(...xs)+64} ${Math.max(...ys)-Math.min(...ys)+64}`
            : '0 0 100 100');

        svg.innerHTML=ts.map((t,i)=>
            `<g transform="translate(${coords[i].join(' ')})">${art(t,p.face,false)}</g>`
        ).join('');

        a.append(svg);

        let btn=document.createElement('button');
        btn.textContent='Save SVG';

        btn.onclick=()=>{
            let link=document.createElement('a');

            link.href=URL.createObjectURL(
                new Blob([svg.outerHTML],{type:'image/svg+xml'})
            );

            link.download='tessell.svg';
            link.click();

            setTimeout(()=>URL.revokeObjectURL(link.href),1000);
        };

        a.append(btn);
        $('artworks').append(a);
    }
}

async function connect(){
    if(db)return;

    if(!config.apiKey){
        throw Error('Multiplayer needs Firebase configuration. Solo practice is available.');
    }

    let [app,auth,database]=await Promise.all(
        ['app','auth','database'].map(x=>
            import(`https://www.gstatic.com/firebasejs/10.14.1/firebase-${x}.js`)
        )
    );

    let instance=app.initializeApp(config);
    let a=auth.getAuth(instance);

    await a.authStateReady();

    uid=(a.currentUser||
        (await auth.signInAnonymously(a)).user).uid;

    db=database.getDatabase(instance);
    api=database;
}

const ref=()=>api.ref(db,'rooms/'+room);
const now=()=>Date.now();

async function tx(fn){
    const target=ref();

    return api.runTransaction(target,s=>{
        if(!s)return;

        let out=fn(s);

        if(out){
            out.expiresAt=now()+TTL;
        }

        return out;
    },{applyLocally:false});
}

const player=()=>({
    name:($('name').value.trim()||'Artist').slice(0,24),
    face:$('face').value,
    hand:[],
    board:[]
});

function saveLocal(){
    if(room&&uid){
        localStorage.setItem(
            'tessell-board:'+room+':'+uid,
            JSON.stringify({game:state?.gameId,tiles})
        );
    }
}

function restoreLocal(){
    try{
        let v=JSON.parse(
            localStorage.getItem('tessell-board:'+room+':'+uid)
        );

        return v?.game===state.gameId?v.tiles:[];
    }catch{
        return [];
    }
}

function stopWatch(){
    unsubscribe?.();
    presenceOff?.();

    clearInterval(heartbeat);
    clearTimeout(pendingPublish);

    unsubscribe=presenceOff=null;
    heartbeat=pendingPublish=null;
}

async function presence(){
    let target=api.ref(db,`rooms/${room}/presence/${uid}`);

    presenceOff=api.onValue(
        api.ref(db,'.info/connected'),
        async snap=>{
            if(!snap.val()||leaving)return;

            try{
                disconnectOp=api.onDisconnect(target);
                await disconnectOp.remove();
                await api.set(target,true);
            }catch(e){
                msg(e.message);
            }
        }
    );
}

async function maintain(){
    if(!room||leaving||!state?.players?.[uid])return;

    let s=state;

    let online=Object.keys(s.presence||{})
        .filter(id=>s.players[id]);

    if(!online.includes(uid))return;

    let next=online.sort()[0];

    if(!online.includes(s.host)&&next===uid){
        await tx(v=>{
            if(v.presence?.[v.host]||!v.presence?.[uid])return;

            v.host=uid;
            return v;
        });
    }

    if(s.host===uid){
        await tx(v=>{
            if(v.host!==uid)return;

            for(let [id,j] of Object.entries(v.requests||{})){
                if(v.status==='lobby'&&
                    Object.keys(v.players).length<6&&
                    !v.players[id]){

                    v.players[id]={
                        name:String(j.name||'Artist').slice(0,24),
                        face:j.face==='warm'?'warm':'cool',
                        hand:[],
                        board:[]
                    };
                }

                delete v.requests[id];
            }

            if(v.status==='playing'&&
                now()-(v.startedAt||now())>=MAX_GAME){

                v.status='finished';
                v.timedOut=true;
            }

            return v;
        });

        try{
            await api.set(
                api.ref(db,'expiry/'+room),
                now()+TTL
            );
        }catch(e){
            console.warn('Expiry update failed:',e);
        }
    }
}

function watch(){
    stopWatch();

    localStorage.setItem('tessell-room',room);

    unsubscribe=api.onValue(ref(),snap=>{
        state=snap.val();

        if(!state){
            msg('Room closed or expired.');
            stopWatch();
            room=null;
            localStorage.removeItem('tessell-room');
            page('home');
            return;
        }

        mode=state.mode;

        let p=state.players?.[uid];

        if(!p){
            if(!leaving)
                msg('Waiting for host to admit you…');
            return;
        }

        face=p.face;
        msg('');

        if(state.status==='lobby'){
            page('lobby');

            $('roomcode').textContent=room;

            $('members').textContent=
                Object.entries(state.players).map(([id,p])=>
                    p.name+(state.presence?.[id]?'':' (offline)')
                ).join(' · ');

            $('start').hidden=state.host!==uid;

            $('start').disabled=
                Object.keys(state.players)
                .filter(id=>state.presence?.[id]).length<2;

        }else if(state.status==='finished'){
            gallery(state.players);

            $('again').hidden=state.host!==uid;

            $('outcome').textContent=state.timedOut
                ? 'Time limit reached'
                : 'TESSELLATE! '+(state.players[state.winner]?.name||'Player')+' wins!';

        }else{
            let hand=p.hand||[];

            if(lastGame!==state.gameId){
                tiles=restoreLocal();

                if(!tiles.length)
                    tiles=p.board||[];

                lastGame=state.gameId;
                selected=null;
                round=-1;
            }

            let old=new Map(tiles.map(t=>[t.id,t]));

            tiles=hand.map(t=>old.get(t.id)||t);

            if($('game').hidden)begin();

            if(round>=0&&state.round>round){
                metrics.draws+=state.round-round;
                msg('MORPH! Everyone draws another tile.');
            }

            round=state.round;

            $('progress').textContent=
                Object.entries(state.players).map(([id,p])=>
                    `${p.name}: ${(p.board||[]).filter(t=>t.x!=null).length}/${(p.hand||[]).length}${state.presence?.[id]?'':' (offline)'}`
                ).join(' · ');

            render();
        }

        if(!presenceOff)presence();

    },e=>msg('Room connection error: '+e.message));

    heartbeat=setInterval(
        ()=>maintain().catch(e=>msg(e.message)),
        4000
    );
}

function safe(fn){
    return async()=>{
        try{
            await fn();
        }catch(e){
            console.error(e);
            msg(e.message);
        }
    };
}

async function cleanup(){
    let snap=await api.get(
        api.query(
            api.ref(db,'expiry'),
            api.orderByValue(),
            api.endAt(now()-60000),
            api.limitToFirst(30)
        )
    );

    for(let id of Object.keys(snap.val()||{})){
        try{
            await api.remove(api.ref(db,'rooms/'+id));
            await api.remove(api.ref(db,'expiry/'+id));
        }catch(e){
            console.warn('Room cleanup skipped:',id,e);
        }
    }
}

$('create').onclick=safe(async()=>{
    await connect();

    try{
        await cleanup();
    }catch(e){
        console.warn('Abandoned-room cleanup unavailable:',e);
    }

    room=Array.from(
        crypto.getRandomValues(new Uint8Array(6)),
        n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]
    ).join('');

    let r=await api.runTransaction(
        ref(),
        s=>s?undefined:{
            host:uid,
            mode,
            status:'lobby',
            round:0,
            expiresAt:now()+TTL,
            players:{[uid]:player()}
        },
        {applyLocally:false}
    );

    if(!r.committed){
        room=null;
        throw Error('Room code collision; try again.');
    }

    try{
        await api.set(
            api.ref(db,'expiry/'+room),
            now()+TTL
        );
    }catch(e){
        console.warn('Room expiry index unavailable:',e);
    }

    watch();
});

$('join').onclick=safe(async()=>{
    await connect();

    room=$('code').value.trim().toUpperCase();

    if(!/^[A-Z0-9]{6}$/.test(room))
        throw Error('Enter a six-character room code.');

    let s=(await api.get(ref())).val();

    if(!s||s.expiresAt<now())
        throw Error('Room unavailable or expired.');

    if(!s.players?.[uid]){
        if(s.status!=='lobby'||Object.keys(s.players).length>=6)
            throw Error('Room unavailable or full.');

        await api.set(
            api.ref(db,`rooms/${room}/requests/${uid}`),
            player()
        );
    }

    watch();
});

$('copy').onclick=safe(async()=>{
    await navigator.clipboard.writeText(
        location.origin+location.pathname+'?room='+room
    );

    msg('Room link copied!');
});

$('start').onclick=safe(()=>tx(s=>{
    if(s.host!==uid||s.status!=='lobby')return;

    for(let id of Object.keys(s.players)){
        if(!s.presence?.[id])
            delete s.players[id];
    }

    let ps=Object.values(s.players);

    if(ps.length<2)return;

    let pool=shuffle(inventory(s.mode)).slice(0,ps.length*24);

    ps.forEach(p=>{
        p.hand=pool.splice(0,8);
        p.board=[];
    });

    s.bag=pool;
    s.status='playing';
    s.round=0;
    s.gameId=crypto.randomUUID();
    s.startedAt=now();

    delete s.winner;
    delete s.timedOut;

    return s;
}));

$('again').onclick=safe(()=>tx(s=>{
    if(s.host!==uid||s.status!=='finished')return;

    s.status='lobby';
    s.round=0;

    delete s.bag;
    delete s.winner;
    delete s.timedOut;

    for(let id of Object.keys(s.players)){
        if(!s.presence?.[id]){
            delete s.players[id];
        }else{
            s.players[id].hand=[];
            s.players[id].board=[];
        }
    }

    return s;
}));

async function leave(){
    if(!room){
        location.href='./';
        return;
    }

    leaving=true;

    clearTimeout(pendingPublish);

    let id=room;

    try{
        await disconnectOp?.cancel();

        await tx(s=>{
            let departed=s.players[uid];

            if(s.status==='playing'&&departed){
                s.bag=shuffle([
                    ...(s.bag||[]),
                    ...(departed.hand||[])
                ]);
            }

            delete s.players[uid];

            if(s.presence)delete s.presence[uid];
            if(s.requests)delete s.requests[uid];

            let ids=Object.keys(s.players);

            if(!ids.length)return null;

            if(s.status==='playing'&&ids.length===1){
                s.status='finished';
                s.winner=ids[0];
            }

            if(s.host===uid)
                s.host=ids.find(x=>s.presence?.[x])||ids[0];

            return s;
        });

        if(!(await api.get(api.ref(db,'rooms/'+id))).exists()){
            try{
                await api.remove(api.ref(db,'expiry/'+id));
            }catch(e){
                console.warn('Expiry cleanup failed:',e);
            }
        }

    }finally{
        stopWatch();

        localStorage.removeItem('tessell-room');
        localStorage.removeItem('tessell-board:'+id+':'+uid);

        room=null;
        state=null;
        tiles=[];
        selected=null;
        round=-1;
        lastGame=null;
        leaving=false;

        page('home');
    }
}

for(let b of document.querySelectorAll('[data-leave]')){
    b.onclick=safe(leave);
}

let invite=new URLSearchParams(location.search).get('room');

if(invite){
    $('code').value=invite;
}else if(localStorage.getItem('tessell-room')){
    $('code').value=localStorage.getItem('tessell-room');
}

$('resume').onclick=safe(async()=>{
    let id=localStorage.getItem('tessell-room');

    if(!id)throw Error('No saved room.');

    $('code').value=id;
    await $('join').onclick();
});

function publish(){
    saveLocal();

    clearTimeout(pendingPublish);

    let target=room;
    let game=state?.gameId;
    let snapshot=tiles.map(t=>({...t}));

    pendingPublish=setTimeout(()=>{
        if(room!==target||leaving||state?.gameId!==game)
            return;

        api.update(
            api.ref(db,`rooms/${room}/players/${uid}`),
            {board:snapshot}
        ).catch(e=>msg(e.message));
    },150);
}

$('call').onclick=safe(async()=>{
    if(!validate(mode,tiles,face).valid)return;

    if(!room){
        if(!bag.length){
            gallery({
                solo:{
                    name:$('name').value||'Artist',
                    face,
                    board:tiles
                }
            });

            $('outcome').textContent='TESSELLATE! Your masterpiece is complete.';
            $('again').hidden=true;

        }else{
            tiles.push(bag.pop());
            metrics.draws++;
            changed();
            msg('MORPH! Draw another tile.');
        }

        return;
    }

    let expected=round;
    let snapshot=tiles.map(t=>({...t}));

    await tx(s=>{
        if(s.status!=='playing'||
            s.round!==expected||
            !s.players[uid])return;

        let p=s.players[uid];

        if((p.hand||[]).length!==snapshot.length||
            !p.hand.every(t=>
                snapshot.some(u=>u.id===t.id&&u.code===t.code)
            )||
            !validate(mode,snapshot,face).valid)return;

        p.board=snapshot;

        let ps=Object.values(s.players);
        let b=s.bag||[];

        if(b.length<ps.length){
            s.status='finished';
            s.winner=uid;
            return s;
        }

        ps.forEach(p=>{
            p.hand=p.hand||[];
            p.hand.push(b.pop());
        });

        s.bag=b;
        s.round++;
        s.lastMorph=uid;

        return s;
    });
});

$('shift').onclick=safe(async()=>{
    let id=selected;

    if(id===null)return;

    if(!room){
        if(bag.length<2)return;

        let old=tiles.find(t=>t.id===id);

        if(!old)return;

        tiles=tiles.filter(t=>t.id!==id);
        tiles.push(bag.pop(),bag.pop());

        bag=shuffle([
            ...bag,
            {id:old.id,code:old.code}
        ]);

        selected=null;
        metrics.shifts++;
        changed();

        msg('SHIFT! One tile exchanged for two.');

        return;
    }

    let result=await tx(s=>{
        let p=s.players[uid];
        let b=s.bag||[];

        if(!p)return;

        if(s.status!=='playing'||
            b.length<Math.max(2,Object.keys(s.players).length))
            return;

        let old=p.hand.find(t=>t.id===id);

        if(!old)return;

        p.hand=p.hand.filter(t=>t.id!==id);
        p.hand.push(b.pop(),b.pop());

        p.board=(p.board||[]).filter(t=>t.id!==id);

        s.bag=shuffle([...b,old]);

        return s;
    });

    if(result.committed){
        metrics.shifts++;
        msg('SHIFT! One tile exchanged for two.');
    }

    selected=null;
    render();
});

$('metrics').onclick=()=>{
    let data={
        edition:mode,
        seconds:Math.round((Date.now()-started)/1000),
        ...metrics
    };

    let a=document.createElement('a');

    a.href=URL.createObjectURL(
        new Blob(
            [JSON.stringify(data,null,2)],
            {type:'application/json'}
        )
    );

    a.download='tessell-playtest.json';
    a.click();

    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
