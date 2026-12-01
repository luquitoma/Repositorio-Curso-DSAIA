import { api } from './api.js';
import { escapeHtml, formatMoney } from './format.js';
import { isValidSlug } from './validation.js';

const app = document.querySelector('#app');
const categoryLinks = document.querySelector('#category-links');
const accountLink = document.querySelector('#account-link');
let categories = [];
let user = null;

const showToast = (message) => {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 3500);
};
function clearFormErrors(form) {
  form.querySelectorAll('[data-field-error]').forEach((message) => {
    message.textContent = '';
    message.classList.add('hidden');
  });
  form.querySelectorAll('[aria-invalid="true"]').forEach((field) => {
    field.removeAttribute('aria-invalid');
  });
}

function showFormErrors(form, fields) {
  const names = Object.keys(fields || {});
  for (const name of names) {
    const field = form.elements.namedItem(name);
    const message = document.querySelector(`#${form.id}-${name}-error`);
    if (!field || !message) continue;
    field.setAttribute('aria-invalid', 'true');
    message.textContent = fields[name];
    message.classList.remove('hidden');
  }
  if (names.length) form.elements.namedItem(names[0])?.focus();
}


function attachImageFallbacks() {
  document.querySelectorAll('img[data-fallback]').forEach((image) => {
    image.addEventListener('error', () => {
      const fallback = document.createElement('div');
      fallback.className = `${image.className.replace('object-cover', '')} flex items-center justify-center bg-ink px-6 text-center font-semibold text-white`;
      fallback.setAttribute('role', 'img');
      fallback.setAttribute('aria-label', `Imagem indisponível: ${image.alt}`);
      fallback.textContent = `Imagem indisponível: ${image.alt}`;
      image.replaceWith(fallback);
    }, { once: true });
  });
}

function card(product) {
  return `<article class="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
    <img data-fallback class="h-52 w-full object-cover" src="${escapeHtml(product.image_url || '')}" alt="${escapeHtml(product.name)}">
    <div class="p-5">
      <p class="text-xs font-bold uppercase tracking-wider text-amber-dark">${escapeHtml(product.category_name)}</p>
      <h3 class="mt-2 text-xl font-bold">${escapeHtml(product.name)}</h3>
      <p class="mt-2 text-sm text-slate-600">${escapeHtml(product.description)}</p>
      <div class="mt-5 flex items-center justify-between">
        <strong>${formatMoney(product.price_cents)} fictícios</strong>
        <a class="rounded-full bg-ink px-4 py-2 text-sm font-bold text-white" href="#/produto/${escapeHtml(product.slug)}">Ver instrumento</a>
      </div>
    </div>
  </article>`;
}

async function renderShell() {
  categoryLinks.setAttribute('aria-busy', 'true');
  categoryLinks.textContent = 'Carregando categorias…';
  try {
    categories = await api.categories();
    categoryLinks.innerHTML = categories.map((category) =>
      `<a href="#/categoria/${escapeHtml(category.slug)}" class="hover:text-amber-dark">${escapeHtml(category.name)}</a>`).join('');
  } finally {
    categoryLinks.setAttribute('aria-busy', 'false');
  }
  try {
    user = await api.me();
  } catch (error) {
    if (error.status !== 401) throw error;
    user = null;
  }
  accountLink.textContent = user ? `Olá, ${user.name.split(' ')[0]}` : 'Entrar';
}

async function renderHome() {
  const products = await api.products();
  app.innerHTML = `<section class="grid items-center gap-10 py-12 md:grid-cols-2">
    <div>
      <p class="font-bold uppercase tracking-[0.3em] text-amber-dark">Encontre seu som</p>
      <h1 class="mt-4 text-5xl font-black leading-tight md:text-7xl">A música começa com uma escolha.</h1>
      <p class="mt-6 max-w-xl text-lg text-slate-600">Instrumentos selecionados para quem está começando,
        praticando e criando novas histórias.</p>
      <a href="#/sobre" class="mt-8 inline-block rounded-full bg-amber px-6 py-3 font-bold text-ink">Conheça nossa filosofia</a>
    </div>
    <div class="rounded-[2rem] bg-ink p-8 text-white shadow-xl">
      <p class="text-sm uppercase tracking-widest text-amber">Experiência Harmonia</p>
      <p class="mt-6 text-3xl font-bold">Explore categorias, descubra instrumentos e simule sua compra.</p>
      <p class="mt-6 text-slate-300">Tudo aqui é fictício: use o sandbox para experimentar sem qualquer cobrança real.</p>
    </div>
  </section>
  <section class="py-8">
    <p class="font-bold text-amber-dark">Seleção da casa</p><h2 class="mt-1 text-3xl font-black">Um pouco de cada universo</h2>
    <div class="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-4">${products.map(card).join('')}</div>
    ${products.length ? '' : '<p class="mt-5 rounded-xl bg-white p-8 text-slate-600">Nosso catálogo está sendo preparado. Volte em breve.</p>'}
  </section>
  <section class="py-8"><h2 class="text-3xl font-black">Explore por categoria</h2>
    <div class="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">${categories.map((category) =>
      `<a class="rounded-2xl bg-white p-6 font-bold shadow-sm hover:ring-2 hover:ring-amber" href="#/categoria/${escapeHtml(category.slug)}">
        ${escapeHtml(category.name)} <span class="ml-2" aria-hidden="true">→</span>
      </a>`).join('') || '<p class="text-slate-600">Nenhuma categoria disponível.</p>'}</div>
  </section>`;
  attachImageFallbacks();
}

async function renderCategory(slug) {
  const category = categories.find((item) => item.slug === slug);
  if (!category) throw new Error('Categoria não encontrada.');
  const products = await api.products(slug);
  app.innerHTML = `<section><p class="font-bold uppercase tracking-widest text-amber-dark">Categoria</p>
    <h1 class="mt-2 text-5xl font-black">${escapeHtml(category.name)}</h1>
    <p class="mt-4 max-w-2xl text-slate-600">${escapeHtml(category.description)}</p>
    <div class="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">${products.length ? products.map(card).join('') :
      '<p class="rounded-xl bg-white p-8 text-slate-600">Ainda não há instrumentos nesta categoria.</p>'}</div></section>`;
  attachImageFallbacks();
}

async function renderProduct(slug) {
  const product = await api.product(slug);
  const idempotencyStorageKey = `instrument-purchase-${product.id}`;
  app.innerHTML = `<section class="grid gap-10 md:grid-cols-2">
    <img data-fallback class="h-[28rem] w-full rounded-3xl object-cover" src="${escapeHtml(product.image_url || '')}" alt="${escapeHtml(product.name)}">
    <div class="self-center"><p class="font-bold uppercase tracking-widest text-amber-dark">${escapeHtml(product.category_name)}</p>
      <h1 class="mt-3 text-5xl font-black">${escapeHtml(product.name)}</h1>
      <p class="mt-6 text-lg text-slate-600">${escapeHtml(product.description)}</p>
      <p class="mt-8 text-3xl font-black">${formatMoney(product.price_cents)} fictícios</p>
      <p class="mt-3 text-sm text-slate-500">${product.available ? 'Disponível para simulação.' : 'Este instrumento está indisponível.'} Compra fictícia, sem pagamento ou entrega real.</p>
      <button id="buy" class="mt-8 rounded-full bg-amber px-6 py-3 font-bold disabled:opacity-50" ${product.available ? '' : 'disabled'}>
        ${product.available ? 'Simular compra' : 'Indisponível'}
      </button></div></section>`;
  attachImageFallbacks();
  document.querySelector('#buy')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      let idempotencyKey = localStorage.getItem(idempotencyStorageKey);
      if (!idempotencyKey) {
        idempotencyKey = crypto.randomUUID();
        localStorage.setItem(idempotencyStorageKey, idempotencyKey);
      }
      await api.order(product.id, idempotencyKey);
      localStorage.removeItem(idempotencyStorageKey);
      showToast('Compra simulada criada com sucesso.');
      location.hash = '/conta';
    } catch (error) {
      showToast(error.message);
      if (error.status === 401) location.hash = '/conta';
      else {
        if (error.status && error.status < 500) localStorage.removeItem(idempotencyStorageKey);
        button.disabled = false;
      }
    }
  });
}

function renderAbout() {
  app.innerHTML = `<section class="mx-auto max-w-3xl py-10"><p class="font-bold uppercase tracking-widest text-amber-dark">Sobre a Harmonia</p>
    <h1 class="mt-3 text-5xl font-black">Instrumentos para aproximar pessoas da própria voz.</h1>
    <p class="mt-8 text-lg leading-8 text-slate-600">Acreditamos que aprender música é construir uma relação
      paciente, curiosa e pessoal com o som. Por isso, nossa loja fictícia apresenta opções para diferentes
      caminhos, sem prometer atalhos e sem transformar a descoberta em pressão.</p>
    <p class="mt-5 text-lg leading-8 text-slate-600">A experiência é transparente: o saldo e os pedidos são
      demonstrações, não representam dinheiro real e não envolvem cobrança, entrega ou saque.</p></section>`;
}

function renderContact() {
  app.innerHTML = `<section class="mx-auto max-w-2xl py-10"><p class="font-bold uppercase tracking-widest text-amber-dark">Contato</p>
    <h1 class="mt-3 text-5xl font-black">Vamos conversar sobre música?</h1>
    <p class="mt-6 text-lg text-slate-600">Para conhecer mais sobre o projeto, visite o perfil:</p>
    <a class="mt-8 inline-block rounded-full bg-ink px-6 py-3 font-bold text-white" href="https://github.com/luquitoma" target="_blank" rel="noopener noreferrer">github.com/luquitoma</a></section>`;
}

function renderAuth() {
  app.innerHTML = `<section class="mx-auto grid max-w-4xl gap-8 md:grid-cols-2">
    <form id="login" class="rounded-2xl bg-white p-8 shadow-sm"><h1 class="text-3xl font-black">Entrar</h1>
      <p id="login-error" data-field-error class="hidden mt-4 text-sm text-red-700" role="alert"></p>
      <label class="mt-6 block text-sm font-bold">Email<input required autocomplete="email" type="email" name="email" class="mt-2 w-full rounded-lg border p-3"></label>
      <label class="mt-4 block text-sm font-bold">Senha<input required autocomplete="current-password" type="password" name="password" class="mt-2 w-full rounded-lg border p-3"></label>
      <button class="mt-6 rounded-full bg-ink px-5 py-3 font-bold text-white">Entrar</button></form>
    <form id="register" class="rounded-2xl bg-white p-8 shadow-sm"><h2 class="text-3xl font-black">Criar conta</h2>
      <label class="mt-6 block text-sm font-bold">Nome<input required minlength="2" maxlength="120" autocomplete="name" name="name" aria-describedby="register-name-error" class="mt-2 w-full rounded-lg border p-3"></label>
      <p id="register-name-error" data-field-error class="hidden text-sm text-red-700" role="alert"></p>
      <label class="mt-4 block text-sm font-bold">Email<input required maxlength="254" autocomplete="email" type="email" name="email" aria-describedby="register-email-error" class="mt-2 w-full rounded-lg border p-3"></label>
      <p id="register-email-error" data-field-error class="hidden text-sm text-red-700" role="alert"></p>
      <label class="mt-4 block text-sm font-bold">Senha (8 a 128 caracteres)<input required minlength="8" maxlength="128" autocomplete="new-password" type="password" name="password" aria-describedby="register-password-error" class="mt-2 w-full rounded-lg border p-3"></label>
      <p id="register-password-error" data-field-error class="hidden text-sm text-red-700" role="alert"></p>
      <button class="mt-6 rounded-full bg-amber px-5 py-3 font-bold">Cadastrar</button></form></section>`;
  document.querySelector('#login').addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormErrors(event.currentTarget);
    const button = event.submitter;
    button.disabled = true;
    try {
      user = await api.login(Object.fromEntries(new FormData(event.target)));
      location.hash = '/conta';
      if (location.hash === '#/conta') await render();
    } catch (error) {
      document.querySelector('#login-error').textContent = error.message;
      document.querySelector('#login-error').classList.remove('hidden');
      button.disabled = false;
    }
  });
  document.querySelector('#register').addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormErrors(event.currentTarget);
    const button = event.submitter;
    button.disabled = true;
    try {
      await api.register(Object.fromEntries(new FormData(event.target)));
      showToast('Conta criada. Agora entre com seus dados.');
      document.querySelector('#login input[name="email"]').value =
        document.querySelector('#register input[name="email"]').value;
      document.querySelector('#login input[name="password"]').focus();
    } catch (error) {
      if (error.fields) showFormErrors(event.currentTarget, error.fields);
      else showToast(error.message);
    } finally {
      button.disabled = false;
    }
  });
}

async function renderAccount() {
  if (!user) return renderAuth();
  user = await api.me();
  const [orders, limits] = await Promise.all([api.orders(), api.sandboxLimits()]);
  const maxCredit = Number(limits.maxCreditCents) / 100;
  app.innerHTML = `<section><div class="flex flex-wrap items-end justify-between gap-4"><div><p class="font-bold text-amber-dark">Minha conta</p>
    <h1 class="mt-2 text-5xl font-black">${escapeHtml(user.name)}</h1></div><button id="logout" class="rounded-full border border-ink px-5 py-2 font-bold">Sair</button></div>
    <div class="mt-10 grid gap-6 md:grid-cols-2"><div class="rounded-2xl bg-ink p-8 text-white"><p class="text-sm uppercase tracking-widest text-amber">Saldo fictício</p>
      <p class="mt-3 text-4xl font-black">${formatMoney(user.balance_cents)}</p><p class="mt-3 text-sm text-slate-300">Sem valor monetário real.</p>
      <form id="credit" class="mt-6 flex gap-2"><label class="sr-only" for="credit-amount">Valor fictício em reais</label>
        <input id="credit-amount" name="amount" type="number" min="0.01" max="${maxCredit}" step="0.01" required placeholder="Valor em R$" class="min-w-0 flex-1 rounded-lg p-3 text-ink">
        <button class="rounded-lg bg-amber px-4 font-bold text-ink">Gerar</button></form>
      <p class="mt-2 text-xs text-slate-300">Limite por crédito: ${formatMoney(limits.maxCreditCents)}. Valor sempre fictício.</p></div>
      <div class="rounded-2xl bg-white p-8 shadow-sm"><h2 class="text-2xl font-black">Sandbox de demonstração</h2>
        <p class="mt-3 text-slate-600">Gere créditos fictícios de até ${formatMoney(limits.maxCreditCents)} por operação e simule compras sem cobrança.</p>
        <a href="#/" class="mt-6 inline-block font-bold text-amber-dark">Continuar explorando →</a></div></div>
    ${user.role === 'admin' ? '<a href="#/admin" class="mt-6 inline-block font-bold text-amber-dark">Abrir painel administrativo →</a>' : ''}
    <h2 class="mt-12 text-3xl font-black">Histórico simulado</h2><div class="mt-5 space-y-3">${orders.length ? orders.map((order) =>
      `<div class="flex flex-wrap justify-between gap-3 rounded-xl bg-white p-5 shadow-sm"><span><strong>#${order.id}</strong> ${escapeHtml(order.product_name)}<small class="ml-3 text-slate-500">${new Date(order.created_at).toLocaleDateString('pt-BR')}</small><small class="ml-3 text-slate-500">Simulado</small></span><strong>${formatMoney(order.total_cents)} fictícios</strong></div>`).join('') :
      '<p class="mt-4 text-slate-600">Nenhuma compra simulada ainda.</p>'}</div></section>`;
  document.querySelector('#logout').addEventListener('click', async (event) => {
    event.currentTarget.disabled = true;
    try {
      await api.logout();
      user = null;
      location.hash = '/';
    } catch (error) {
      showToast(error.message);
      event.currentTarget.disabled = false;
    }
  });
  document.querySelector('#credit').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    try {
      await api.credit(Math.round(Number(new FormData(event.target).get('amount')) * 100));
      showToast('Saldo fictício atualizado.');
      await renderAccount();
    } catch (error) {
      showToast(error.message);
      button.disabled = false;
    }
  });
}

async function renderAdmin() {
  if (!user || user.role !== 'admin') return renderAuth();
  const products = await api.products();
  app.innerHTML = `<section><p class="font-bold text-amber-dark">Gestão do catálogo</p><h1 class="mt-2 text-5xl font-black">Painel administrativo</h1>
    <p class="mt-4 max-w-2xl text-slate-600">Cadastre categorias e produtos que aparecerão no catálogo público.</p>
    <div class="mt-10 grid gap-8 md:grid-cols-2"><form id="new-category" class="rounded-2xl bg-white p-8 shadow-sm"><h2 class="text-2xl font-black">Nova categoria</h2>
      <label class="mt-5 block text-sm font-bold">Nome<input required maxlength="120" name="name" class="mt-2 w-full rounded-lg border p-3"></label>
      <label class="mt-3 block text-sm font-bold">Slug<input required maxlength="120" pattern="[a-z0-9]+(-[a-z0-9]+)*" name="slug" class="mt-2 w-full rounded-lg border p-3"></label>
      <label class="mt-3 block text-sm font-bold">Descrição<textarea required name="description" class="mt-2 w-full rounded-lg border p-3"></textarea></label>
      <button class="mt-4 rounded-full bg-ink px-5 py-3 font-bold text-white">Salvar categoria</button></form>
    <form id="new-product" class="rounded-2xl bg-white p-8 shadow-sm"><h2 class="text-2xl font-black">Novo produto</h2>
      <label class="mt-5 block text-sm font-bold">Categoria<select required name="categoryId" class="mt-2 w-full rounded-lg border p-3">${categories.map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`).join('')}</select></label>
      <label class="mt-3 block text-sm font-bold">Nome<input required maxlength="160" name="name" class="mt-2 w-full rounded-lg border p-3"></label>
      <label class="mt-3 block text-sm font-bold">Slug<input required maxlength="160" pattern="[a-z0-9]+(-[a-z0-9]+)*" name="slug" class="mt-2 w-full rounded-lg border p-3"></label>
      <label class="mt-3 block text-sm font-bold">Descrição<textarea required name="description" class="mt-2 w-full rounded-lg border p-3"></textarea></label>
      <label class="mt-3 block text-sm font-bold">Preço fictício em centavos<input required name="priceCents" type="number" min="1" step="1" class="mt-2 w-full rounded-lg border p-3"></label>
      <label class="mt-3 block text-sm font-bold">URL da imagem (opcional)<input name="imageUrl" type="url" class="mt-2 w-full rounded-lg border p-3"></label>
      <button class="mt-4 rounded-full bg-amber px-5 py-3 font-bold">Salvar produto</button></form></div></section>
    <section class="mt-12"><h2 class="text-3xl font-black">Produtos publicados</h2>
      <div class="mt-5 space-y-3">${products.map((product) => `<article class="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-white p-5 shadow-sm">
        <div><h3 class="font-bold">${escapeHtml(product.name)}</h3><p class="text-sm text-slate-600">${escapeHtml(product.category_name)} · ${formatMoney(product.price_cents)} fictícios · ${product.available ? 'Disponível' : 'Indisponível'}</p></div>
          <div class="flex flex-wrap gap-2"><button data-toggle="${product.id}" data-available="${!product.available}" class="rounded-full border border-ink px-4 py-2 text-sm font-bold">${product.available ? 'Marcar indisponível' : 'Tornar disponível'}</button>
          <button data-edit="${product.id}" class="rounded-full border border-ink px-4 py-2 text-sm font-bold">Editar</button>
          <button data-archive="${product.id}" class="rounded-full border border-red-700 px-4 py-2 text-sm font-bold text-red-700">Arquivar</button></div>
          <form data-edit-form="${product.id}" class="mt-4 hidden grid gap-3 sm:grid-cols-2">
            <label class="text-sm font-bold">Nome<input name="name" required maxlength="160" value="${escapeHtml(product.name)}" class="mt-1 w-full rounded-lg border p-2"></label>
            <label class="text-sm font-bold">Slug<input name="slug" required maxlength="160" pattern="[a-z0-9]+(-[a-z0-9]+)*" value="${escapeHtml(product.slug)}" class="mt-1 w-full rounded-lg border p-2"></label>
            <label class="text-sm font-bold sm:col-span-2">Descrição<textarea name="description" required class="mt-1 w-full rounded-lg border p-2">${escapeHtml(product.description)}</textarea></label>
            <label class="text-sm font-bold">Categoria<select name="categoryId" class="mt-1 w-full rounded-lg border p-2">${categories.map((category) =>
              `<option value="${category.id}" ${category.slug === product.category_slug ? 'selected' : ''}>${escapeHtml(category.name)}</option>`).join('')}</select></label>
            <label class="text-sm font-bold">Preço fictício em centavos<input name="priceCents" required type="number" min="1" step="1" value="${Number(product.price_cents)}" class="mt-1 w-full rounded-lg border p-2"></label>
            <label class="text-sm font-bold sm:col-span-2">URL da imagem<input name="imageUrl" type="url" value="${escapeHtml(product.image_url || '')}" class="mt-1 w-full rounded-lg border p-2"></label>
            <button class="w-fit rounded-full bg-ink px-4 py-2 text-sm font-bold text-white">Salvar alterações</button>
          </form>
      </article>`).join('') || '<p class="text-slate-600">Nenhum produto publicado.</p>'}</div></section>`;

  document.querySelector('#new-category').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const data = Object.fromEntries(new FormData(event.target));
      if (!isValidSlug(data.slug)) throw new Error('Use um slug com letras minúsculas, números e hífens.');
      await api.createCategory(data);
      showToast('Categoria criada.');
      await renderShell();
      await renderAdmin();
    } catch (error) {
      showToast(error.message);
    }
  });
  document.querySelector('#new-product').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const data = Object.fromEntries(new FormData(event.target));
      data.categoryId = Number(data.categoryId);
      data.priceCents = Number(data.priceCents);
      if (!isValidSlug(data.slug)) throw new Error('Use um slug com letras minúsculas, números e hífens.');
      await api.createProduct(data);
      showToast('Produto criado.');
      await renderShell();
      await renderAdmin();
    } catch (error) {
      showToast(error.message);
    }
  });
  document.querySelectorAll('[data-toggle]').forEach((button) => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await api.updateProduct(Number(button.dataset.toggle), { available: button.dataset.available === 'true' });
        await renderShell();
        await renderAdmin();
      } catch (error) {
        showToast(error.message);
        button.disabled = false;
      }
    });
    document.querySelectorAll('[data-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        document.querySelector(`[data-edit-form="${button.dataset.edit}"]`).classList.toggle('hidden');
      });
    });
    document.querySelectorAll('[data-edit-form]').forEach((form) => {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = event.submitter;
        button.disabled = true;
        const data = Object.fromEntries(new FormData(form));
        data.categoryId = Number(data.categoryId);
        data.priceCents = Number(data.priceCents);
        if (!isValidSlug(data.slug)) throw new Error('Use um slug com letras minúsculas, números e hífens.');
        try {
          await api.updateProduct(Number(form.dataset.editForm), data);
          showToast('Produto atualizado.');
          await renderShell();
          await renderAdmin();
        } catch (error) {
          showToast(error.message);
          button.disabled = false;
        }
      });
    });
  });
  document.querySelectorAll('[data-archive]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!window.confirm('Arquivar este produto? Ele continuará visível nos pedidos antigos.')) return;
      button.disabled = true;
      try {
        await api.archiveProduct(Number(button.dataset.archive));
        showToast('Produto arquivado.');
        await renderShell();
        await renderAdmin();
      } catch (error) {
        showToast(error.message);
        button.disabled = false;
      }
    });
  });
}

async function render() {
  try {
    await renderShell();
    const [route, value] = location.hash.slice(1).split('/').filter(Boolean);
    if (!route) await renderHome();
    else if (route === 'categoria') await renderCategory(value);
    else if (route === 'produto') await renderProduct(value);
    else if (route === 'sobre') renderAbout();
    else if (route === 'contato') renderContact();
    else if (route === 'conta') await renderAccount();
    else if (route === 'admin') await renderAdmin();
    else renderHome();
  } catch (error) {
    app.innerHTML = `<div role="alert" class="rounded-xl bg-red-50 p-6 text-red-800">Não foi possível carregar esta página: ${escapeHtml(error.message)}</div>`;
  }
}

window.addEventListener('hashchange', render);
render();
