import type { Metadata } from "next";
import { FormMessage } from "@/components/ui/form-message";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Política de Privacidade" };

// Rascunho alinhado a SECURITY.md §7. O texto final exige revisão jurídica antes da abertura pública.
export default function PrivacyPage() {
  return (
    <article className="space-y-4">
      <PageHeader title="Política de Privacidade" description="Versão preliminar." />
      <FormMessage status="error" message="Rascunho: texto em elaboração, sujeito a revisão jurídica." />
      <h2 className="font-display text-2xl font-semibold">Dados que coletamos</h2>
      <p>
        E-mail, nome, nome de usuário e data de nascimento (usada só para confirmar a idade mínima e nunca exibida).
        Não coletamos CPF, documentos, gênero ou sua localização.
      </p>
      <h2 className="font-display text-2xl font-semibold">Quem vê o que você publica</h2>
      <p>
        A visibilidade escolhida em cada post (público, seguidores ou só você) vale para os outros usuários. Para moderação
        e segurança da comunidade, os administradores da Fighterz podem ver todos os posts e treinos registrados, inclusive
        os privados e os apagados que ainda estão no prazo de exclusão. Cada consulta da equipe fica registrada em um
        histórico de auditoria.
      </p>
      <h2 className="font-display text-2xl font-semibold">Check-in nos treinos</h2>
      <p>
        Ao fazer check-in numa aula, a academia onde a aula acontece e o professor que dá a aula veem esse check-in (data,
        modalidade e aula), mesmo que sua jornada esteja privada. Treinos registrados sem aula ou academia não são
        compartilhados com eles.
      </p>
      <h2 className="font-display text-2xl font-semibold">Seus direitos (LGPD)</h2>
      <p>
        Você pode corrigir seus dados no perfil e excluir sua conta a qualquer momento em Configurações. A exclusão
        apaga seu perfil e seu conteúdo.
      </p>
    </article>
  );
}
