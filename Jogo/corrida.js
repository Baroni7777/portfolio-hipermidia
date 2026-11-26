/*
  ================================================================
  JOGO DE CORRIDA 3D — Three.js
  ================================================================
  Arquivo: Jogo/corrida.js
  Carregado no fim de curriculo_multimidia.html, depois do Three.js
  (build clássico r159, que cria a variável global THREE).

  Roteiro para explicar o código:
  1. Configuração
  2. Cena, câmera e renderizador
  3. Luzes
  4. Pista e cenário (pista infinita)
  5. Carros (modelos feitos com formas simples)
  6. Controles (teclado, botões e toque)
  7. Estados do jogo (pronto → jogando → fim)
  8. Loop principal (movimento, novos carros e colisão)
  9. Tamanho da tela e visibilidade
*/
(function () {
  "use strict";

  // Se o Three.js não carregou (sem internet, por exemplo), avisa e para aqui.
  if (typeof THREE === "undefined") {
    const botao = document.getElementById("btnStart");
    if (botao) botao.textContent = "sem conexão: Three.js não carregou";
    return;
  }

  /* ---------------------------------------------------------------
     1. CONFIGURAÇÃO
     Todos os números que mudam a "sensação" do jogo ficam aqui.
     --------------------------------------------------------------- */
  const AJUSTES = {
    faixas: [-2.4, 0, 2.4],   // posição X de cada faixa: esquerda, meio, direita
    velocidadeInicial: 20,    // unidades por segundo
    velocidadeMaxima: 60,
    aceleracao: 0.8,          // quanto a velocidade aumenta a cada segundo
    zSurgimento: -130,        // onde os carros aparecem (longe, escondidos pela neblina)
    zRemocao: 14,             // atrás da câmera: o objeto saiu da tela
    coresInimigos: [0xff7b72, 0x79c0ff, 0xffa657, 0xd2a8ff, 0xe3b341]
  };

  // Elementos HTML que o jogo controla
  const palco      = document.getElementById("gameStage");
  const overlay    = document.getElementById("gameOverlay");
  const ovTitle    = document.getElementById("ovTitle");
  const ovText     = document.getElementById("ovText");
  const btnStart   = document.getElementById("btnStart");
  const hudPontos  = document.getElementById("hudPontos");
  const hudVel     = document.getElementById("hudVel");
  const hudRecorde = document.getElementById("hudRecorde");

  /* ---------------------------------------------------------------
     2. CENA, CÂMERA E RENDERIZADOR
     - Scene: o "mundo" onde colocamos os objetos.
     - PerspectiveCamera: o olho do jogador (ângulo, proporção, perto, longe).
     - WebGLRenderer: desenha a cena dentro de um <canvas> usando a GPU.
     --------------------------------------------------------------- */
  const cena = new THREE.Scene();
  cena.background = new THREE.Color(0x0b0e14);
  cena.fog = new THREE.Fog(0x0b0e14, 35, 125); // a neblina esconde onde os objetos "nascem"

  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 200);
  camera.position.set(0, 5, 11);   // um pouco acima e atrás do carro
  camera.lookAt(0, 0, -12);        // olhando para a frente da pista

  const renderizador = new THREE.WebGLRenderer({ antialias: true });
  renderizador.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  palco.prepend(renderizador.domElement); // coloca o <canvas> dentro do palco

  /* ---------------------------------------------------------------
     3. LUZES
     Os materiais "Standard" precisam de luz para aparecer.
     --------------------------------------------------------------- */
  cena.add(new THREE.HemisphereLight(0xcfe3ff, 0x0b0e14, 1.4)); // luz ambiente (céu/chão)
  const sol = new THREE.DirectionalLight(0xffffff, 1.6);        // luz direcional, como o sol
  sol.position.set(6, 12, 8);
  cena.add(sol);

  /* ---------------------------------------------------------------
     4. PISTA E CENÁRIO
     Truque principal: o carro do jogador NÃO anda para a frente.
     É o cenário que vem em direção à câmera; quando passa dela,
     volta para o fundo. Assim a pista parece infinita.
     --------------------------------------------------------------- */

  // Função auxiliar: cria uma caixa colorida (opcionalmente brilhante)
  function caixa(largura, altura, profundidade, cor, brilha = false) {
    return new THREE.Mesh(
      new THREE.BoxGeometry(largura, altura, profundidade),
      new THREE.MeshStandardMaterial({
        color: cor,
        emissive: brilha ? cor : 0x000000,
        emissiveIntensity: brilha ? 0.8 : 0
      })
    );
  }

  // Chão e asfalto: planos deitados (giramos -90° no eixo X)
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(200, 260), new THREE.MeshStandardMaterial({ color: 0x0d1117 }));
  chao.rotation.x = -Math.PI / 2;
  chao.position.set(0, -0.02, -100);
  cena.add(chao);

  const asfalto = new THREE.Mesh(new THREE.PlaneGeometry(8, 260), new THREE.MeshStandardMaterial({ color: 0x1a212c }));
  asfalto.rotation.x = -Math.PI / 2;
  asfalto.position.z = -100;
  cena.add(asfalto);

  // Linhas verdes nas bordas da pista
  for (const x of [-4, 4]) {
    const borda = caixa(0.15, 0.03, 260, 0x7ee787, true);
    borda.position.set(x, 0, -100);
    cena.add(borda);
  }

  // Objetos que se movem e são "reciclados" (faixas tracejadas e postes)
  const moveis = [];

  function criarRepetidos(quantidade, espacamento, criar) {
    for (let i = 0; i < quantidade; i++) {
      const objeto = criar();
      objeto.position.z = -i * espacamento;
      objeto.userData.ciclo = quantidade * espacamento; // distância para voltar ao fundo
      cena.add(objeto);
      moveis.push(objeto);
    }
  }

  // Faixas tracejadas entre as pistas
  for (const x of [-1.2, 1.2]) {
    criarRepetidos(16, 9, () => {
      const traco = caixa(0.14, 0.02, 3, 0xe6edf3);
      traco.position.x = x;
      return traco;
    });
  }

  // Postes luminosos nas laterais
  for (const lado of [-1, 1]) {
    criarRepetidos(10, 14, () => {
      const poste = caixa(0.25, 1.6, 0.25, lado < 0 ? 0x79c0ff : 0xd2a8ff, true);
      poste.position.set(lado * 5.2, 0.8, 0);
      return poste;
    });
  }

  function moverCenario(dt, velocidadeAtual) {
    for (const objeto of moveis) {
      objeto.position.z += velocidadeAtual * dt;           // vem em direção à câmera
      if (objeto.position.z > AJUSTES.zRemocao) {
        objeto.position.z -= objeto.userData.ciclo;        // volta para o fundo
      }
    }
  }

  /* ---------------------------------------------------------------
     5. CARROS
     Cada carro é um Group (grupo) com caixas e cilindros.
     Geometrias e materiais são criados UMA vez e compartilhados
     entre todos os carros, o que economiza memória.
     --------------------------------------------------------------- */
  const GEOMETRIAS = {
    carroceria: new THREE.BoxGeometry(1.7, 0.55, 3.2),
    cabine:     new THREE.BoxGeometry(1.35, 0.5, 1.5),
    roda:       new THREE.CylinderGeometry(0.36, 0.36, 0.3, 16),
    luz:        new THREE.BoxGeometry(0.35, 0.15, 0.05)
  };

  const MATERIAIS = {
    vidro:    new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: 0.3, roughness: 0.2 }),
    pneu:     new THREE.MeshStandardMaterial({ color: 0x111111 }),
    farol:    new THREE.MeshBasicMaterial({ color: 0xfff6c8 }), // "Basic" não depende de luz: sempre aceso
    lanterna: new THREE.MeshBasicMaterial({ color: 0xff4d4d })
  };

  const materiaisPorCor = new Map();
  function materialDaCor(cor) {
    if (!materiaisPorCor.has(cor)) {
      materiaisPorCor.set(cor, new THREE.MeshStandardMaterial({ color: cor, metalness: 0.3, roughness: 0.5 }));
    }
    return materiaisPorCor.get(cor);
  }

  function criarCarro(cor) {
    const carro = new THREE.Group();

    const corpo = new THREE.Mesh(GEOMETRIAS.carroceria, materialDaCor(cor));
    corpo.position.y = 0.55;
    carro.add(corpo);

    const cabine = new THREE.Mesh(GEOMETRIAS.cabine, MATERIAIS.vidro);
    cabine.position.set(0, 1.05, 0.2);
    carro.add(cabine);

    // Quatro rodas: o cilindro nasce "em pé", então giramos 90° no eixo Z
    const rodas = [];
    for (const [x, z] of [[-0.85, -1.05], [0.85, -1.05], [-0.85, 1.05], [0.85, 1.05]]) {
      const roda = new THREE.Mesh(GEOMETRIAS.roda, MATERIAIS.pneu);
      roda.rotation.z = Math.PI / 2;
      roda.position.set(x, 0.36, z);
      carro.add(roda);
      rodas.push(roda);
    }

    // Faróis na frente (Z negativo) e lanternas atrás (Z positivo)
    for (const x of [-0.55, 0.55]) {
      const farol = new THREE.Mesh(GEOMETRIAS.luz, MATERIAIS.farol);
      farol.position.set(x, 0.6, -1.61);
      const lanterna = new THREE.Mesh(GEOMETRIAS.luz, MATERIAIS.lanterna);
      lanterna.position.set(x, 0.6, 1.61);
      carro.add(farol, lanterna);
    }

    carro.userData.rodas = rodas; // guardamos as rodas para girá-las depois
    return carro;
  }

  // Carro do jogador (verde), sempre no mesmo Z
  const jogador = criarCarro(0x7ee787);
  jogador.position.z = 3;
  cena.add(jogador);

  /* ---------------------------------------------------------------
     6. CONTROLES
     O jogador só escolhe a faixa (0, 1 ou 2). O movimento suave
     até a faixa é feito no loop (passo 8).
     --------------------------------------------------------------- */
  let faixa = 1;           // começa no meio
  let jogoVisivel = false; // só ouvimos o teclado quando o jogo está na tela

  function mudarFaixa(direcao) {
    if (estado !== "jogando") return;
    faixa = THREE.MathUtils.clamp(faixa + direcao, 0, AJUSTES.faixas.length - 1);
  }

  window.addEventListener("keydown", evento => {
    if (!jogoVisivel) return;
    const tecla = evento.key.toLowerCase();

    if (tecla === "arrowleft" || tecla === "a") {
      if (estado === "jogando") { evento.preventDefault(); mudarFaixa(-1); }
    } else if (tecla === "arrowright" || tecla === "d") {
      if (estado === "jogando") { evento.preventDefault(); mudarFaixa(1); }
    } else if (tecla === " ") {
      evento.preventDefault();               // impede a página de rolar
      if (estado !== "jogando") iniciar();
    }
  });

  document.getElementById("btnLeft").addEventListener("click", () => mudarFaixa(-1));
  document.getElementById("btnRight").addEventListener("click", () => mudarFaixa(1));
  btnStart.addEventListener("click", iniciar);

  // Deslizar o dedo para os lados no celular
  let toqueInicioX = null;
  palco.addEventListener("touchstart", e => { toqueInicioX = e.touches[0].clientX; }, { passive: true });
  palco.addEventListener("touchend", e => {
    if (toqueInicioX === null) return;
    const deslocamento = e.changedTouches[0].clientX - toqueInicioX;
    if (Math.abs(deslocamento) > 30) mudarFaixa(Math.sign(deslocamento));
    toqueInicioX = null;
  });

  /* ---------------------------------------------------------------
     7. ESTADOS DO JOGO
     "pronto"  → tela inicial
     "jogando" → corrida acontecendo
     "fim"     → bateu; mostra a pontuação
     --------------------------------------------------------------- */
  let estado = "pronto";
  let velocidade = AJUSTES.velocidadeInicial;
  let distancia = 0;
  let tempoAteProximoCarro = 0;
  const inimigos = [];

  let recorde = 0;
  try { recorde = Number(localStorage.getItem("recordeCorrida")) || 0; } catch { /* navegador sem localStorage */ }

  function pontos() { return Math.floor(distancia / 5); }

  function atualizarHud() {
    hudPontos.textContent = pontos();
    hudVel.textContent = estado === "jogando" ? Math.round(velocidade * 5) : 0;
    hudRecorde.textContent = recorde;
  }

  function iniciar() {
    // remove os carros da partida anterior
    inimigos.forEach(carro => cena.remove(carro));
    inimigos.length = 0;

    faixa = 1;
    jogador.position.x = 0;
    jogador.rotation.y = 0;
    velocidade = AJUSTES.velocidadeInicial;
    distancia = 0;
    tempoAteProximoCarro = 0.8;
    estado = "jogando";
    overlay.classList.add("oculto");
  }

  function terminar() {
    estado = "fim";
    if (pontos() > recorde) {
      recorde = pontos();
      try { localStorage.setItem("recordeCorrida", recorde); } catch { /* ignora */ }
    }
    ovTitle.textContent = "batida! 💥";
    ovText.textContent = `Você fez ${pontos()} pontos. Recorde: ${recorde}.`;
    btnStart.textContent = "↻ jogar de novo";
    overlay.classList.remove("oculto");
    atualizarHud();
  }

  // Cria 1 ou 2 carros em faixas diferentes (nunca 3, senão não há saída)
  function gerarCarros() {
    const faixasLivres = [0, 1, 2].sort(() => Math.random() - 0.5); // embaralha
    const quantidade = Math.random() < 0.3 ? 2 : 1;

    for (let i = 0; i < quantidade; i++) {
      const cor = AJUSTES.coresInimigos[Math.floor(Math.random() * AJUSTES.coresInimigos.length)];
      const carro = criarCarro(cor);
      carro.position.set(AJUSTES.faixas[faixasLivres[i]], 0, AJUSTES.zSurgimento);
      cena.add(carro);
      inimigos.push(carro);
    }
  }

  /* ---------------------------------------------------------------
     8. LOOP PRINCIPAL
     Roda cerca de 60 vezes por segundo. "dt" (delta) é o tempo em
     segundos desde o último quadro: multiplicar a velocidade por dt
     deixa o jogo igual em computadores rápidos e lentos.
     --------------------------------------------------------------- */
  function atualizar(dt) {
    // a) acelera aos poucos até o limite
    velocidade = Math.min(AJUSTES.velocidadeMaxima, velocidade + AJUSTES.aceleracao * dt);
    distancia += velocidade * dt;

    // b) move o jogador suavemente até a faixa escolhida (interpolação)
    const alvoX = AJUSTES.faixas[faixa];
    const diferenca = alvoX - jogador.position.x;
    jogador.position.x += diferenca * Math.min(1, dt * 10);
    jogador.rotation.y = -diferenca * 0.12;  // inclina o carro durante a troca de faixa

    // c) gira as rodas de acordo com a velocidade
    for (const roda of jogador.userData.rodas) roda.rotation.x -= (velocidade * dt) / 0.36;

    // d) cria novos carros; quanto mais rápido, menor o intervalo
    tempoAteProximoCarro -= dt;
    if (tempoAteProximoCarro <= 0) {
      gerarCarros();
      tempoAteProximoCarro = (1.3 + Math.random() * 0.5) * (AJUSTES.velocidadeInicial / velocidade);
    }

    // e) move os carros inimigos, testa colisão e remove os que passaram
    for (let i = inimigos.length - 1; i >= 0; i--) {
      const carro = inimigos[i];
      carro.position.z += velocidade * dt;

      // Colisão: compara a distância nos eixos X e Z com o tamanho do carro
      const distX = Math.abs(carro.position.x - jogador.position.x);
      const distZ = Math.abs(carro.position.z - jogador.position.z);
      if (distX < 1.5 && distZ < 3.0) {
        terminar();
        return;
      }

      if (carro.position.z > AJUSTES.zRemocao) {
        cena.remove(carro);
        inimigos.splice(i, 1);
      }
    }

    atualizarHud();
  }

  const relogio = new THREE.Clock();

  function quadro() {
    const dt = Math.min(relogio.getDelta(), 0.05); // limita o dt se a aba travar

    if (estado === "jogando") atualizar(dt);

    // na tela inicial o cenário anda devagar; no fim, para
    const velocidadeCenario = estado === "jogando" ? velocidade : estado === "pronto" ? 8 : 0;
    moverCenario(dt, velocidadeCenario);

    renderizador.render(cena, camera); // desenha o quadro
  }

  /* ---------------------------------------------------------------
     9. TAMANHO DA TELA E VISIBILIDADE
     - ResizeObserver: ajusta o canvas quando o palco muda de tamanho.
     - IntersectionObserver: só roda o loop quando o jogo está visível,
       para não gastar processamento enquanto a pessoa lê o portfólio.
     --------------------------------------------------------------- */
  function ajustarTamanho() {
    const largura = palco.clientWidth;
    const altura = palco.clientHeight;
    renderizador.setSize(largura, altura);
    camera.aspect = largura / altura;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(ajustarTamanho).observe(palco);
  ajustarTamanho();

  new IntersectionObserver(([entrada]) => {
    jogoVisivel = entrada.isIntersecting;
    renderizador.setAnimationLoop(jogoVisivel ? quadro : null);
  }).observe(palco);

  // Three.js carregou: libera o botão
  btnStart.disabled = false;
  btnStart.textContent = "▶ iniciar corrida";
  atualizarHud();
  renderizador.render(cena, camera);

})();
