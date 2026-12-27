const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 12e6 });
app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_, res) => res.json({ ok: true, game: "DEEZY BABA" }));

const rooms = new Map();
const MAX_PLAYERS = 5;
function cleanRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  room.players = room.players.filter(p => io.sockets.sockets.has(p.id));
  if (!room.players.length) rooms.delete(code);
  else io.to(code).emit("room-state", room);
}
function snapshot(room) {
  return { code: room.code, players: room.players.map(p => ({ id:p.id, name:p.name, score:p.score })),
    hostId: room.hostId, round: room.round, status: room.status };
}
io.on("connection", socket => {
  socket.on("create-room", ({name}, cb) => {
    let code;
    do { code = Math.random().toString(36).slice(2,6).toUpperCase(); } while (rooms.has(code));
    const player = { id:socket.id, name:String(name||"Oyuncu").slice(0,16), score:0 };
    const room = { code, players:[player], hostId:socket.id, round:0, status:"waiting" };
    rooms.set(code, room); socket.join(code); cb({ok:true, room:snapshot(room)});
    io.to(code).emit("room-state", snapshot(room));
  });
  socket.on("join-room", ({code,name}, cb) => {
    code=String(code||"").toUpperCase().trim(); const room=rooms.get(code);
    if (!room) return cb({ok:false,error:"Bu oda bulunamadı."});
    if (room.players.length>=MAX_PLAYERS) return cb({ok:false,error:"Oda dolu (en fazla 5 kişi)."});
    if (room.status==="playing") return cb({ok:false,error:"Oyun başlamış; sonraki turda katılabilirsin."});
    room.players.push({id:socket.id,name:String(name||"Oyuncu").slice(0,16),score:0});
    socket.join(code); cb({ok:true,room:snapshot(room)}); io.to(code).emit("room-state",snapshot(room));
  });
  socket.on("start-round", ({code,clip}, cb) => {
    const room=rooms.get(code); if (!room || room.hostId!==socket.id) return;
    if (!clip || !clip.data || clip.data.length>10e6) return cb && cb({ok:false,error:"Ses dosyası geçersiz veya çok büyük."});
    room.round++; room.status="playing";
    io.to(code).emit("round-start", {round:room.round,clip});
    if(cb) cb({ok:true});
  });
  socket.on("submit-take", ({code,audio,mime}, cb) => {
    const room=rooms.get(code); if(!room || room.status!=="playing" || !room.players.some(p=>p.id===socket.id)) return;
    io.to(code).emit("take-ready",{playerId:socket.id,audio,mime});
    if(cb) cb({ok:true});
  });
  socket.on("award-point", ({code,playerId}, cb) => {
    const room=rooms.get(code); if(!room || room.hostId!==socket.id) return;
    const p=room.players.find(x=>x.id===playerId); if(p) p.score++;
    room.status="waiting"; io.to(code).emit("room-state",snapshot(room)); io.to(code).emit("round-ended");
    if(cb) cb({ok:true});
  });
  socket.on("end-round", ({code}) => { const r=rooms.get(code); if(r && r.hostId===socket.id){r.status="waiting";io.to(code).emit("round-ended");io.to(code).emit("room-state",snapshot(r));} });
  socket.on("disconnect",()=>{ for(const [code,room] of rooms){ if(room.players.some(p=>p.id===socket.id)){room.players=room.players.filter(p=>p.id!==socket.id);if(room.hostId===socket.id)room.hostId=room.players[0]?.id||null;cleanRoom(code);if(rooms.has(code))io.to(code).emit("room-state",snapshot(room));} }});
});
const port=process.env.PORT||3000;
server.listen(port,()=>console.log(`DEEZY BABA running on http://localhost:${port}`));