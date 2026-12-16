// Cloud Functions v2 do EscalaFácil.
// As funções entram na Etapa 3 (criarEmpresa, publicarSemana, ...).
import { setGlobalOptions } from 'firebase-functions/v2';

// São Paulo: mais perto dos clientes. Teto de instâncias para conter custo.
setGlobalOptions({ region: 'southamerica-east1', maxInstances: 10 });
