import { levelInfo } from '../game/meta.ts';
import type { SaveData } from '../game/save.ts';
import { account, connectGoogle, guestDaysLeft, signOutGoogle } from '../online/account.ts';
import { onlineEnabled } from '../online/online.ts';
import { artIcon, closeModal, esc, openModal, toast } from './dom.ts';

/** Lugar da seção "Conta" numa tela (preenchida depois, quando a sessão responde). */
export const accountSlot = () => (onlineEnabled() ? '<section class="slab acct" data-acct><p class="muted small">Carregando conta…</p></section>' : '');

const G_ICON = `<svg class="g-ic" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;

const dias = (n: number) => (n === 1 ? '1 dia' : `${n} dias`);

/** O que acontece sem o Google (texto único, usado no aviso, na faixa e nos Ajustes). */
export const guestLoss = (n: number) =>
  `Sem o Google, sua conta é apagada em <b>${dias(n)}</b>: amigos, ranking e cavernas do Criativo somem. E o progresso fica preso a este celular: trocar de aparelho, limpar o navegador ou desinstalar apaga tudo.`;

/** Abre o Google a partir de um botão (mostra "Abrindo…" e volta ao normal se der erro). */
export async function startGoogle(b: HTMLButtonElement) {
  const label = b.querySelector('span');
  const before = label?.textContent ?? '';
  b.disabled = true;
  if (label) label.textContent = 'Abrindo o Google…';
  const err = await connectGoogle();
  if (err) {
    toast(err);
    b.disabled = false;
    if (label) label.textContent = before;
  }
}

/** Botão do Google pronto (o clique é ligado por quem usa, com startGoogle). */
export const googleButton = (text = 'Salvar progresso com Google') => `<button class="btn-google" data-g="link">${G_ICON}<span>${text}</span></button>`;

/** Convite em tela cheia para entrar com o Google. */
export function guestModal(days: number, first: boolean) {
  openModal(
    `<div class="reward-show"><span class="rays"></span><img class="rs-img" src="assets/ui/icon-cloud.webp" alt=""></div>
     <small class="eyebrow">Conta temporária</small>
     <h2>${first ? 'Guarde seu progresso' : `Sua conta some em ${dias(days)}`}</h2>
     <p>${guestLoss(days)}</p>
     <p class="muted small">Com o Google é um toque: fica salvo para sempre e dá para jogar em qualquer celular.</p>
     ${googleButton()}
     <button class="btn stone" data-act="later" style="width:100%;margin-top:10px">Agora não</button>`,
    { later: () => closeModal() },
  );
  document.querySelector<HTMLButtonElement>('#modal [data-g=link]')?.addEventListener('click', (e) => void startGoogle(e.currentTarget as HTMLButtonElement));
}

/** Preenche as seções "Conta" que estiverem na tela. */
export async function fillAccount(root: ParentNode = document) {
  const slots = [...root.querySelectorAll<HTMLElement>('[data-acct]')];
  if (!slots.length) return;
  const acc = await account();
  for (const el of slots) {
    if (!acc) {
      el.innerHTML = '<p class="muted small">Sem conexão com o servidor agora. Seu progresso continua salvo neste aparelho.</p>';
      continue;
    }
    const days = guestDaysLeft(acc) ?? 7;
    el.innerHTML = acc.anon
      ? `<div class="acct-head warn"><b>⚠ Conta temporária · ${dias(days)}</b><small>${guestLoss(days)}</small></div>
         ${googleButton()}`
      : `<div class="acct-head ok"><b>${G_ICON} Salvo na nuvem</b><small>${esc(acc.email ?? 'Conta Google')}</small></div>
         <p class="muted small" style="margin:0">Entre com esse Google em outro celular para continuar de onde parou.</p>
         <button class="btn stone small" data-g="out">Sair da conta</button>`;
    el.querySelector<HTMLButtonElement>('[data-g=link]')?.addEventListener('click', (e) => void startGoogle(e.currentTarget as HTMLButtonElement));
    el.querySelector<HTMLButtonElement>('[data-g=out]')?.addEventListener('click', () => signOutModal());
  }
}

function signOutModal() {
  openModal(
    `<h2>Sair da conta Google?</h2>
     <p class="muted">Seu progresso fica salvo na nuvem. Neste aparelho o jogo começa do zero até você entrar de novo com o mesmo Google.</p>
     <div class="row"><button class="btn stone" data-act="no">Ficar</button><button class="btn danger" data-act="yes">Sair</button></div>`,
    {
      no: () => closeModal(),
      yes: async (b) => {
        b.setAttribute('disabled', '');
        b.textContent = 'Salvando…';
        const ok = await signOutGoogle();
        if (!ok) {
          closeModal();
          toast('Não deu para salvar na nuvem agora. Conecte na internet e tente de novo.');
        }
      },
    },
  );
}

const summary = (d: SaveData) => {
  const lv = levelInfo(d.xp || 0).lv;
  const st = Object.values(d.stars ?? {}).reduce((a, n) => a + (n || 0), 0);
  return `<b>Nível ${lv}</b><small>💎 ${Math.floor(d.diamonds || 0)} · ★ ${st} · Infinito ${d.infiniteBest || 0} m</small>`;
};

/** Os dois saves têm progresso: qual fica? (o outro é substituído). */
export function chooseSave(cloud: SaveData, local: SaveData): Promise<boolean> {
  return new Promise((done) => {
    openModal(
      `<h2>Qual progresso usar?</h2>
       <p class="muted">Essa conta Google já tem um progresso salvo. O que você não escolher será substituído.</p>
       <div class="col">
         <button class="save-pick" data-act="cloud"><span>${artIcon('icon-cloud.webp')} Da conta</span>${summary(cloud)}</button>
         <button class="save-pick" data-act="local"><span>📱 Deste aparelho</span>${summary(local)}</button>
       </div>`,
      {
        cloud: () => {
          closeModal();
          done(true);
        },
        local: () => {
          closeModal();
          done(false);
        },
      },
      { cls: 'blocking' },
    );
  });
}
