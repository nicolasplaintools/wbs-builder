// The inline message bar under the toolbar: plain messages, errors and small forms. No modal dialogs.

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

export function createBar(el, { onClose } = {}) {
  const clear = () => {
    el.hidden = true;
    el.replaceChildren();
    el.classList.remove('error');
  };

  return {
    clear,
    message(text, error = false) {
      if (!text) return clear();
      el.replaceChildren(text);
      el.hidden = false;
      el.classList.toggle('error', error);
    },
    // text + optional fields [{ name, label, type, value, min, step, options (values, or [value, label] pairs) }] + actions [{ label, primary, run(values) }]
    ask({ text, fields = [], actions }) {
      const form = h('form', { class: 'bar-form' });
      if (text) form.append(h('span', { class: 'bar-text' }, text));
      const inputs = {};
      for (const f of fields) {
        const input = f.options
          ? h('select', { name: f.name }, ...f.options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return Object.assign(h('option', { value: v }, l), { selected: v === f.value }); }))
          : h('input', { name: f.name, type: f.type ?? 'text', value: f.value ?? '', ...(f.min !== undefined ? { min: f.min } : {}), ...(f.step ? { step: f.step } : {}), required: '' });
        inputs[f.name] = input;
        form.append(h('label', {}, f.label + ' ', input));
      }
      const close = () => { clear(); onClose?.(); };
      actions.forEach((a, i) => {
        const b = h('button', { type: i === 0 ? 'submit' : 'button' }, a.label);
        if (i > 0) b.addEventListener('click', () => { close(); a.run?.(); });
        form.append(b);
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const values = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]));
        close();
        actions[0].run?.(values);
      });
      form.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
      el.replaceChildren(form);
      el.hidden = false;
      el.classList.remove('error');
      (Object.values(inputs)[0] ?? form.querySelector('button')).focus();
    },
  };
}
