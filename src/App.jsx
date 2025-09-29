import CardDistributionAnimation from "./components/cardDistribution/CardDistributionAnimation";
// import TossModelViewer from "./components/toss/TossModelViewer";

function App() {
  return (
    <div className="App">
      <header className="App-header">
        <h1>Coin Toss Game</h1>
      </header>
      <main>
        {/* <TossModelViewer /> */}
        <CardDistributionAnimation />
      </main>
    </div>
  );
}

export default App;
