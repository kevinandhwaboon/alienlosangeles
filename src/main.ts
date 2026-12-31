import '@fontsource/saira/500.css';
import '@fontsource/saira/600.css';
import './ui/base.css';

const app = document.getElementById('app')!;
app.innerHTML = `
  <section class="title">
    <h1>SALTLINE</h1>
    <p>A Marine squad, a stranded city bus, and something walking out of the surf. The first mission is still being built.</p>
    <a href="${import.meta.env.BASE_URL}sandbox/">Open the sandbox</a>
  </section>`;
