// Profil : nom, thème, notifications par e-mail, mot de passe.
import { api } from '../api';
import { GererMesure } from '../Consentement';
import { Layout } from '../Layout';
import { MESURE_ACTIVE } from '../mesure';
import { useSession } from '../session';
import { ConnectorCard } from './Connector';
import { Button, checked, Field, Form, useToast, val } from '../ui';

export function ProfilePage() {
  const { me, refresh } = useSession();
  const { toast } = useToast();
  if (!me) return null;
  return (
    <Layout active="profil">
      <div className="narrow stack">
        <h1>Mon profil</h1>
        <div className="card">
          <Form onSubmit={async (f) => {
            await api('PATCH', '/api/me', { name: val(f, 'name'), theme: val(f, 'theme'), notif_assign: checked(f, 'notif_assign'), notif_daily: checked(f, 'notif_daily') });
            toast('Profil enregistré.');
            await refresh();
          }}>
            <Field label="Nom"><input name="name" defaultValue={me.name} /></Field>
            <Field label="E-mail"><input value={me.email} disabled readOnly /></Field>
            <Field label="Thème">
              <select name="theme" defaultValue={me.theme}>
                <option value="clair">Clair</option><option value="sombre">Sombre</option><option value="auto">Automatique (selon l'ordinateur)</option>
              </select>
            </Field>
            <Field label="Langue"><select disabled><option>Français</option></select></Field>
            <h3>E-mails</h3>
            <label className="check field"><input type="checkbox" name="notif_assign" defaultChecked={me.notif_assign} />Quand un ticket m'est assigné</label>
            <label className="check field"><input type="checkbox" name="notif_daily" defaultChecked={me.notif_daily} />Résumé quotidien de mes tickets ouverts</label>
            <Button type="submit" primary>Enregistrer</Button>
          </Form>
        </div>
        <ConnectorCard />
        {MESURE_ACTIVE && (
          <div className="card">
            <h2>Mesure d'usage</h2>
            <p>Avec votre accord, CapJ mesure l'usage du site et ses erreurs. Le contenu de vos projets n'est jamais transmis.</p>
            <GererMesure />
          </div>
        )}
        <div className="card">
          <h2>Mot de passe</h2>
          <Form onSubmit={async (f) => {
            if (val(f, 'new_password') !== val(f, 'new_password_confirm')) throw new Error('Les deux mots de passe ne sont pas identiques.');
            await api('PATCH', '/api/me', { current_password: val(f, 'current_password'), new_password: val(f, 'new_password') });
            f.reset();
            toast('Mot de passe modifié.');
          }}>
            <Field label="Mot de passe actuel"><input name="current_password" type="password" autoComplete="current-password" /></Field>
            <Field label="Nouveau mot de passe" hint="8 caractères minimum."><input name="new_password" type="password" autoComplete="new-password" /></Field>
            <Field label="Confirmer le nouveau mot de passe"><input name="new_password_confirm" type="password" autoComplete="new-password" /></Field>
            <Button type="submit">Changer le mot de passe</Button>
          </Form>
        </div>
      </div>
    </Layout>
  );
}
