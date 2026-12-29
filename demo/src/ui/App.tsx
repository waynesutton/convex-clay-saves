import "../../index.css";
import "./app.css";
import { mount } from "clay/ui";
import { useEffect, useState } from "react";
import { resolve } from "../cloud/claySaves";
import { save, syncNow, useCloud } from "../cloud/save";
import { startRound } from "../game/arena";
import { go, useGame, type Screen } from "../game/state";
import { clearRequests, enterCode, loadScores, postBest, showCode, useRequests } from "./requests";

function open(screen: Screen): void {
    clearRequests();
    go(screen);
}

function Message() {
    const message = useRequests((state) => state.message);
    if (message === "") return null;
    return <p className="message">{message}</p>;
}

function Status() {
    const label = useCloud((state) => state.label);
    const online = useCloud((state) => state.online);
    return (
        <div className="status">
            <span className={online ? "dot online" : "dot"} />
            <span>{label}</span>
        </div>
    );
}

function Title() {
    const data = useCloud((state) => state.data);
    return (
        <div className="screen">
            <h1>Orb Run</h1>
            <div className="totals">
                <span className="coin" />
                <span id="coins">{data.coins}</span>
                <span className="muted">Best {data.best}</span>
            </div>
            <button className="primary" onClick={() => startRound()}>Play</button>
            <button onClick={() => open("scores")}>Leaderboard</button>
            <button onClick={() => open("link")}>Link a device</button>
        </div>
    );
}

function Hud() {
    const orbs = useGame((state) => state.orbs);
    const timeLeft = useGame((state) => state.timeLeft);
    return (
        <div className="hud">
            <span className="time">{timeLeft}</span>
            <span className="coin" />
            <span>{orbs}</span>
        </div>
    );
}

function RoundOver() {
    const orbs = useGame((state) => state.orbs);
    const data = useCloud((state) => state.data);
    const working = useRequests((state) => state.working);
    const [name, setName] = useState(data.name);
    return (
        <div className="screen">
            <h1>+{orbs}</h1>
            <div className="totals">
                <span className="coin" />
                <span id="coins">{data.coins}</span>
                <span className="muted">Best {data.best}</span>
            </div>
            <div className="row">
                <input id="name" value={name} maxLength={24} placeholder="Name" onChange={(event) => setName(event.target.value)} />
                <button disabled={working} onClick={() => { postBest(name); }}>Post best</button>
            </div>
            <Message />
            <button className="primary" onClick={() => startRound()}>Play again</button>
            <button onClick={() => open("title")}>Back</button>
        </div>
    );
}

function LinkDevice() {
    const code = useRequests((state) => state.code);
    const expires = useRequests((state) => state.expires);
    const working = useRequests((state) => state.working);
    const [typed, setTyped] = useState("");
    return (
        <div className="screen">
            <h1>Link a device</h1>
            {code === ""
                ? <button disabled={working} onClick={() => { showCode(); }}>Show a code</button>
                : <div className="code"><strong id="code">{code}</strong><span className="muted">{expires}</span></div>}
            <div className="row">
                <input id="link-code" value={typed} maxLength={12} placeholder="Enter a code" onChange={(event) => setTyped(event.target.value)} />
                <button id="link" disabled={working} onClick={() => { enterCode(typed); }}>Link</button>
            </div>
            <Message />
            <button onClick={() => open("title")}>Back</button>
        </div>
    );
}

function Scores() {
    const entries = useRequests((state) => state.entries);
    useEffect(() => { loadScores(); }, []);
    return (
        <div className="screen">
            <h1>Leaderboard</h1>
            <Message />
            <div className="scores">
                {entries.map((entry, index) => (
                    <div key={index} className={entry.you ? "score you" : "score"}>
                        <span className="rank">{index + 1}</span>
                        <span className="name">{entry.name}</span>
                        <span>{entry.score}</span>
                    </div>
                ))}
            </div>
            <button onClick={() => open("title")}>Back</button>
        </div>
    );
}

function Conflict() {
    const local = save.get();
    const cloud = save.getCloudCopy();
    function choose(keep: "local" | "cloud"): void {
        resolve("save", keep);
        syncNow();
    }
    return (
        <div className="screen">
            <h1>Choose a save</h1>
            <div className="choices">
                <div className="choice">
                    <span className="muted">This device</span>
                    <strong>{local.coins} coins</strong>
                    <span>Best {local.best}</span>
                    <button onClick={() => choose("local")}>Keep this device</button>
                </div>
                <div className="choice">
                    <span className="muted">Cloud</span>
                    <strong>{cloud.coins} coins</strong>
                    <span>Best {cloud.best}</span>
                    <button onClick={() => choose("cloud")}>Keep cloud save</button>
                </div>
            </div>
        </div>
    );
}

function App() {
    const screen = useGame((state) => state.screen);
    const conflict = useCloud((state) => state.conflict);
    if (conflict && screen !== "play") return <Conflict />;
    return (
        <div className="layer">
            {screen === "title" && <Title />}
            {screen === "play" && <Hud />}
            {screen === "over" && <RoundOver />}
            {screen === "link" && <LinkDevice />}
            {screen === "scores" && <Scores />}
            <Status />
        </div>
    );
}

mount(<App />);
