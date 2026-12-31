import '@fontsource/saira/500.css';
import '@fontsource/saira/600.css';
import './ui/base.css';

const app = document.getElementById('app')!;
app.innerHTML = `
  <section class="title">
    <h1>Sandbox</h1>
    <p>The test arena loads here.</p>
    <a href="${import.meta.env.BASE_URL}">Back to the title</a>
  </section>`;
