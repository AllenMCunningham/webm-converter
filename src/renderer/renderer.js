const api = window.converter;
const formatsEl = document.getElementById('formats');
const dropEl = document.getElementById('drop');
const jobsEl = document.getElementById('jobs');
const jobsSection = document.getElementById('jobs-section');
const isMac = api.platform === 'darwin';
document.body.classList.add(isMac ? 'mac' : 'win');
document.querySelector('.drop-small').textContent =
  `or click to choose from your ${isMac ? 'Mac' : 'computer'}`;

// ---- format picker ----
api.getState().then(({ format, formats }) => {
  for (const f of formats) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'format';
    btn.setAttribute('role', 'radio');
    btn.dataset.key = f.key;
    btn.innerHTML = '<span class="format-label"></span><span class="format-hint"></span>';
    btn.querySelector('.format-label').textContent = f.label;
    btn.querySelector('.format-hint').textContent = f.hint;
    btn.addEventListener('click', () => select(f.key));
    formatsEl.appendChild(btn);
  }
  select(format);
});

function select(key) {
  for (const btn of formatsEl.children) {
    btn.setAttribute('aria-checked', String(btn.dataset.key === key));
  }
  api.setFormat(key);
}

// ---- adding files ----
dropEl.addEventListener('click', () => api.chooseFiles());

// Block the browser default of opening a dropped file anywhere in the window.
for (const evt of ['dragover', 'drop']) document.addEventListener(evt, (e) => e.preventDefault());

let dragDepth = 0;
dropEl.addEventListener('dragenter', () => { dragDepth++; dropEl.classList.add('over'); });
dropEl.addEventListener('dragleave', () => { if (--dragDepth === 0) dropEl.classList.remove('over'); });
dropEl.addEventListener('drop', (e) => {
  dragDepth = 0;
  dropEl.classList.remove('over');
  if (e.dataTransfer.files.length) api.addFiles(e.dataTransfer.files);
});

// ---- job list ----
const rows = new Map();

function fmtTime(s) {
  s = Math.floor(s || 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

api.onJobUpdate((job) => {
  jobsSection.hidden = false;
  let row = rows.get(job.id);
  if (!row) {
    row = document.createElement('li');
    row.className = 'job';
    row.innerHTML = `
      <div class="job-text">
        <div class="job-name"></div>
        <div class="job-status"></div>
        <div class="bar"><div class="bar-fill"></div></div>
      </div>
      <button type="button" class="job-action"></button>`;
    jobsEl.prepend(row);
    rows.set(job.id, row);
  }

  const name = row.querySelector('.job-name');
  const status = row.querySelector('.job-status');
  const fill = row.querySelector('.bar-fill');
  const bar = row.querySelector('.bar');
  const action = row.querySelector('.job-action');

  row.dataset.status = job.status;
  name.textContent = job.outputName || job.name;
  bar.classList.toggle('indeterminate', job.status === 'working' && job.fraction == null);
  fill.style.width = `${Math.round((job.fraction || 0) * 100)}%`;
  action.hidden = false;

  switch (job.status) {
    case 'waiting':
      status.textContent = 'Waiting in line…';
      action.textContent = 'Cancel';
      action.onclick = () => api.cancel(job.id);
      break;
    case 'working':
      status.textContent = job.fraction != null
        ? `Converting… ${Math.round(job.fraction * 100)}%`
        : `Converting… ${fmtTime(job.seconds)} done`;
      action.textContent = 'Cancel';
      action.onclick = () => api.cancel(job.id);
      break;
    case 'done':
      status.textContent = 'All done! ✅';
      action.textContent = isMac ? 'Show in Finder' : 'Show in folder';
      action.onclick = () => api.reveal(job.output);
      break;
    case 'cancelled':
      status.textContent = 'Cancelled';
      action.hidden = true;
      break;
    case 'error':
      status.textContent = `Oops: ${job.error}`;
      action.hidden = true;
      break;
  }
});
