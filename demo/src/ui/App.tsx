import "../../index.css";
import "./app.css";
import { mount } from "clay/ui";
import { useEffect, useState } from "react";
import { resolve } from "../cloud/claySaves";
import { CLOUD, SAVE_KEY, save, syncNow, useCloud } from "../cloud/save";
import { startRound } from "../game/battle";
import { LEVELS, go, useGame, type Screen } from "../game/state";
import { clearRequests, enterCode, loadScores, postBest, showCode, unlinkOthers, useRequests } from "./requests";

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

/** 12345 becomes 12,345. */
function grouped(value: number): string {
    const digits = String(value);
    let text = "";
    for (let i = 0; i < digits.length; i++) {
        if (i > 0 && (digits.length - i) % 3 === 0) text += ",";
        text += digits.charAt(i);
    }
    return text;
}

function Totals() {
    const data = useCloud((state) => state.data);
    return (
        <div className="totals">
            <span>Best <strong>{grouped(data.best)}</strong></span>
            <span>Invaders stopped <strong id="stopped">{grouped(data.stopped)}</strong></span>
        </div>
    );
}

function Title() {
    return (
        <div className="title">
            <Totals />
            <button className="primary" onClick={() => startRound()}>Play</button>
            <div className="row">
                {/* Both need a server, so a build without one leaves them out. */}
                {CLOUD && <button onClick={() => open("scores")}>Leaderboard</button>}
                {CLOUD && <button onClick={() => open("link")}>Link a device</button>}
                {/* Clay's window.close() quits the game. A game opened full screen has no other way out. */}
                <button id="quit" onClick={() => window.close()}>Quit</button>
            </div>
        </div>
    );
}

function Ship() {
    return (
        <svg className="ship" viewBox="0 0 15 7">
            <path d="M7 0h1v1h1v2h5v1h1v3H0V4h1V3h5V1h1z" fill="#3df51a" />
        </svg>
    );
}

function Hud() {
    const score = useGame((state) => state.score);
    const lives = useGame((state) => state.lives);
    const level = useGame((state) => state.level);
    const multiplier = useGame((state) => state.multiplier);
    const power = useGame((state) => state.power);
    const banner = useGame((state) => state.banner);
    const ships: number[] = [];
    for (let i = 0; i < lives; i++) ships.push(i);
    return (
        <div>
            <div className="hud left">
                <span id="score">{grouped(score)}</span>
                {multiplier > 1 && <span key={multiplier} className="multiplier">x{multiplier}</span>}
                {power !== "" && <span className={"power " + power}>{power}</span>}
            </div>
            <div className="hud right">
                <span className="level">Round {level}/{LEVELS.length} {LEVELS[level - 1].name}</span>
                {ships.map((ship) => <Ship key={ship} />)}
            </div>
            {banner !== "" && <div key={banner} className="banner">{banner}</div>}
        </div>
    );
}

function RoundOver() {
    const score = useGame((state) => state.score);
    const level = useGame((state) => state.level);
    const won = useGame((state) => state.won);
    const data = useCloud((state) => state.data);
    const working = useRequests((state) => state.working);
    const [name, setName] = useState(data.name);
    const record = score > 0 && score >= data.best;
    return (
        <div className="screen">
            <span className={won ? "won" : "muted"}>{won ? "You saved Earth" : "Round " + level + "/" + LEVELS.length + " " + LEVELS[level - 1].name}</span>
            {record && <span className="record">New best</span>}
            <h1>{grouped(score)}</h1>
            <Totals />
            {CLOUD && <div className="row">
                <input id="name" value={name} maxLength={24} placeholder="Name" onChange={(event) => setName(event.target.value)} />
                <button disabled={working} onClick={() => { postBest(name); }}>Post best</button>
            </div>}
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
            <button id="unlink" disabled={working} onClick={() => { unlinkOthers(); }}>Unlink other devices</button>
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
                        <span>{grouped(entry.score)}</span>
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
        resolve(SAVE_KEY, keep);
        syncNow();
    }
    return (
        <div className="screen">
            <h1>Choose a save</h1>
            <div className="choices">
                <div className="choice">
                    <span className="muted">This device</span>
                    <strong>{grouped(local.stopped)} stopped</strong>
                    <span>Best {grouped(local.best)}</span>
                    <button onClick={() => choose("local")}>Keep this device</button>
                </div>
                <div className="choice">
                    <span className="muted">Cloud</span>
                    <strong>{grouped(cloud.stopped)} stopped</strong>
                    <span>Best {grouped(cloud.best)}</span>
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
