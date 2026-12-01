const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");
const app = express(), server = http.createServer(app), io = new Server(server);
app.use(express.static("public"));
app.get("/health", (_,res)=>res.json({ok:true,game:"FlockoJack"}));
const rooms = new Map();
const suits = ["♠","♥","♦","♣"], ranks = ["A","2","3","4","5","6","7","8","9","10","J","Q","K"];
const makeDeck = () => suits.flatMap(s=>ranks.map(r=>({s,r,id:crypto.randomUUID()}))).sort(()=>Math.random()-.5);
const value = cards => { let n=0,a=0; for(const c of cards){if(c.r==="A"){n+=11;a++}else n+=["J","Q","K"].includes(c.r)?10:Number(c.r)} while(n>21&&a-- >0)n-=10; return n };
const pub = room => ({code:room.code,host:room.host,started:room.started,players:room.players.map(p=>({id:p.id,name:p.name,chips:p.chips,bet:p.bet,hand:p.hand,done:p.done,stood:p.stood,busted:p.busted})),dealer:room.dealer,phase:room.phase,turn:room.turn,message:room.message});
function emit(room){io.to(room.code).emit("state",pub(room))}
function draw(room){return room.deck.pop()}
function start(room){
 if(room.started||room.players.length<1)return;
 room.started=true;room.phase="playing";room.message="Les mises sont fermées. À vous de jouer.";
 room.deck=makeDeck();room.dealer=[draw(room),draw(room)];
 for(const p of room.players){p.hand=[draw(room),draw(room)];p.done=false;p.stood=false;p.busted=false;p.bet=Math.max(1,Math.min(p.bet||10,p.chips))}
 room.turn=0;advance(room);emit(room)
}
function advance(room){
 while(room.turn<room.players.length && room.players[room.turn].done)room.turn++;
 if(room.turn>=room.players.length){room.phase="dealer";while(value(room.dealer)<17)room.dealer.push(draw(room));room.players.forEach(p=>{const v=value(p.hand),d=value(room.dealer);p.result=p.busted?"Perdu":d>21||v>d?"Gagné":v===d?"Égalité":"Perdu";if(p.result==="Gagné")p.chips+=p.bet;else if(p.result==="Perdu")p.chips-=p.bet});room.phase="finished";room.message="Manche terminée.";return}
 room.message="Au tour de "+room.players[room.turn].name+"."
}
function current(room,socket){return room&&room.started&&room.phase==="playing"&&room.players[room.turn]?.id===socket.id}
io.on("connection",socket=>{
 socket.on("create",({name})=>{const code=crypto.randomBytes(3).toString("hex").toUpperCase();const room={code,host:socket.id,players:[],dealer:[],started:false,phase:"lobby",message:"En attente des joueurs."};rooms.set(code,room);join(room,socket,name)});
 socket.on("join",({code,name})=>{const room=rooms.get(String(code||"").toUpperCase());if(!room)return socket.emit("errorMsg","Salon introuvable.");join(room,socket,name)});
 function join(room,socket,name){if(room.started)return socket.emit("errorMsg","La partie a déjà commencé.");if(room.players.length>=6)return socket.emit("errorMsg","Salon complet (6 joueurs maximum).");if(room.players.some(p=>p.id===socket.id))return;socket.join(room.code);room.players.push({id:socket.id,name:String(name||"Joueur").slice(0,16),chips:1000,bet:50,hand:[],done:false});socket.data.room=room.code;emit(room)}
 socket.on("bet",amount=>{const room=rooms.get(socket.data.room),p=room?.players.find(x=>x.id===socket.id);if(!p||room.started)return;p.bet=Math.max(1,Math.min(500,Math.floor(Number(amount)||1),p.chips));emit(room)});
 socket.on("start",()=>{const room=rooms.get(socket.data.room);if(room&&room.host===socket.id)start(room)});
 socket.on("hit",()=>{const room=rooms.get(socket.data.room);if(!current(room,socket))return;const p=room.players[room.turn];p.hand.push(draw(room));if(value(p.hand)>=21){p.busted=value(p.hand)>21;p.done=true;advance(room)}else room.message=p.name+" pioche.";emit(room)});
 socket.on("stand",()=>{const room=rooms.get(socket.data.room);if(!current(room,socket))return;room.players[room.turn].done=true;room.players[room.turn].stood=true;advance(room);emit(room)});
 socket.on("restart",()=>{const room=rooms.get(socket.data.room);if(!room||room.host!==socket.id||room.phase!=="finished")return;room.started=false;room.phase="lobby";room.dealer=[];room.players.forEach(p=>{p.hand=[];p.done=false;p.result=null;p.bet=Math.min(50,p.chips)});room.message="Nouvelle manche prête.";emit(room)});
 socket.on("disconnect",()=>{const room=rooms.get(socket.data.room);if(!room)return;room.players=room.players.filter(p=>p.id!==socket.id);if(!room.players.length)rooms.delete(room.code);else{if(room.host===socket.id)room.host=room.players[0].id;if(room.started&&room.phase==="playing"){const i=room.players.findIndex(p=>p.id===socket.id);if(i===room.turn)advance(room)}emit(room)}})
});
const port=process.env.PORT||3000;server.listen(port,"0.0.0.0",()=>console.log("FlockoJack on "+port));