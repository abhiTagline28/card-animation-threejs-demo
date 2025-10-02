import CardDistributionAnimation from "./components/cardDistribution/CardDistributionAnimation";
// import GirlAnimation from "./components/GirlAnimation";
import GirlAnimation1 from "./components/GirlAnimation1";
// import TossModelViewer from "./components/toss/TossModelViewer";

function App() {
  return (
    <div className="App">
      {/* AI animated background layer */}
      <div className="ai-bg" aria-hidden="true" />

      <div className="app-content">
        <header className="App-header">
          <h1>Coin Toss Game</h1>
        </header>
        <main>
          {/* <TossModelViewer /> */}
          {/* <GirlAnimation /> */}

          <CardDistributionAnimation />
          {/* <GirlAnimation1 /> */}
        </main>
      </div>
    </div>
  );
}

export default App;
