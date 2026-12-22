import { useEffect, useRef, useState } from 'react'
import { BREAK_REMINDER_CHOICES, TV_SAVER_CHOICES, type AppInfo, type BackupEntry, type EpicAccount, type FriendAlerts, type LogInfo, type TvAuto, type TvSaverMode, type Preferences, type SteamAccount } from '@shared/types'
import { locale, t, tn, type LanguageChoice } from '@shared/i18n'
import { firstOfMonth } from './format'
import { Modal } from './Modal'
import { RobotWearLayer } from './RobotWear'
import robotUrl from './assets/relais-robot.png'
import { accessoryState, ACCESSORIES, toggleWear, type AccessoryId, type RobotProgress } from './wardrobe'
import { UpdateSetting, type useUpdate } from './Update'
import { IS_LINUX } from './system'

export type SettingsTab = 'general' | 'steam' | 'epic'

interface Props {
  tab: SettingsTab
  prefs: Preferences
  onPrefsChange: (changes: Partial<Preferences>) => void
  /** Paliers du robot (null tant que la bibliothèque n'est pas lue). */
  robot: RobotProgress | null
  robotWorn: AccessoryId[]
  steam: SteamAccount
  epic: EpicAccount
  onClose: () => void
  onSteamChanged: (account: SteamAccount) => void
  onEpicChanged: (account: EpicAccount) => void
  update: ReturnType<typeof useUpdate>
  onOpenUpdate: () => void
}

const tabLabel = (tab: SettingsTab): string => (tab === 'general' ? t('Général') : tab === 'steam' ? 'Steam' : 'Epic Games')

/** Fenêtre « Réglages » : options générales, puis un onglet par plateforme qui a un compte en ligne. */
export function SettingsModal(props: Props): React.JSX.Element {
  const { tab: initialTab, prefs, onPrefsChange, robot, robotWorn, steam, epic, onClose, onSteamChanged, onEpicChanged, update, onOpenUpdate } = props
  const [tab, setTab] = useState<SettingsTab>(initialTab)
  return (
    <Modal title={t('Réglages')} onClose={onClose}>
      <div className="tabs" role="tablist">
        {(['general', 'steam', 'epic'] as const).map((id) => {
          const connected = id === 'general' ? null : id === 'steam' ? steam.configured : epic.configured
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`tabs__tab tabs__tab--${id}${tab === id ? ' tabs__tab--active' : ''}`}
              onClick={() => setTab(id)}
            >
              {tabLabel(id)}
              {connected !== null && (
                <span className={`tabs__state${connected ? ' tabs__state--on' : ''}`} aria-label={connected ? t('connecté') : t('non connecté')} />
              )}
            </button>
          )
        })}
      </div>
      {tab === 'general' ? (
        <GeneralPanel prefs={prefs} onChange={onPrefsChange} robot={robot} robotWorn={robotWorn} update={update} onOpenUpdate={onOpenUpdate} />
      ) : tab === 'steam' ? (
        <SteamPanel account={steam} onChanged={onSteamChanged} />
      ) : (
        <EpicPanel account={epic} onChanged={onEpicChanged} />
      )}
    </Modal>
  )
}

function SteamPanel({ account, onChanged }: { account: SteamAccount; onChanged: (a: SteamAccount) => void }): React.JSX.Element {
  const [editing, setEditing] = useState(!account.configured)
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [profile, setProfile] = useState(account.steamId ?? account.detectedSteamId ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const keyRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) keyRef.current?.focus()
  }, [editing])

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const result = await window.api.saveSteamAccount({ apiKey, profile })
    setSaving(false)
    if (result.ok) {
      setApiKey('')
      setEditing(false)
      onChanged(result.account)
    } else {
      setError(result.error)
    }
  }

  const disconnect = async (): Promise<void> => {
    onChanged(await window.api.removeSteamAccount())
    setEditing(true)
  }

  if (!editing && account.configured) {
    return (
      <div className="account">
        <div className="account__identity">
          {account.avatar ? <img className="account__avatar" src={account.avatar} alt="" /> : <div className="account__avatar" />}
          <div>
            <p className="account__name">{account.personaName ?? t('Compte Steam')}</p>
            <p className="account__id">SteamID {account.steamId}</p>
          </div>
          <span className="account__status">{t('Connecté')}</span>
        </div>
        <p className="modal__text">
          {IS_LINUX
            ? t('L’application lit tes jeux possédés, ton temps de jeu et ta liste d’amis avec l’API officielle de Steam. La clé est chiffrée par le trousseau de ton bureau sur ce PC.')
            : t('L’application lit tes jeux possédés, ton temps de jeu et ta liste d’amis avec l’API officielle de Steam. La clé est chiffrée par Windows sur ce PC.')}
        </p>
        <div className="modal__actions">
          <button type="button" className="button button--ghost button--danger" onClick={disconnect}>
            {t('Déconnecter')}
          </button>
          <button type="button" className="button" onClick={() => setEditing(true)}>
            {t('Changer de clé ou de profil')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <form className="form" onSubmit={submit}>
      <p className="modal__text">
        {IS_LINUX
          ? t('Avec une clé API Steam, l’application affiche aussi les jeux que tu possèdes sans les avoir installés, ton temps de jeu et l’activité de tes amis. La clé reste sur ce PC, chiffrée par le trousseau de ton bureau.')
          : t('Avec une clé API Steam, l’application affiche aussi les jeux que tu possèdes sans les avoir installés, ton temps de jeu et l’activité de tes amis. La clé reste sur ce PC, chiffrée par Windows.')}
      </p>

      <label className="field">
        <span className="field__label">{t('Clé API Steam')}</span>
        <div className="field__row">
          <input
            ref={keyRef}
            className="field__input field__input--mono"
            type={showKey ? 'text' : 'password'}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={t('32 caractères')}
            autoComplete="off"
            spellCheck={false}
            required
          />
          <button type="button" className="button button--ghost" onClick={() => setShowKey((s) => !s)}>
            {showKey ? t('Masquer') : t('Afficher')}
          </button>
        </div>
        <span className="field__hint">
          {t('Ta clé se trouve sur')}{' '}
          <button type="button" className="link" onClick={() => window.api.openExternalPage('steam-api-key')}>
            steamcommunity.com/dev/apikey
          </button>
          .
        </span>
      </label>

      <label className="field">
        <span className="field__label">{t('Profil Steam')}</span>
        <input
          className="field__input"
          type="text"
          value={profile}
          onChange={(e) => setProfile(e.target.value)}
          placeholder={t('SteamID64, nom de profil ou adresse du profil')}
          spellCheck={false}
          required
        />
        {account.detectedSteamId && profile === account.detectedSteamId && (
          <span className="field__hint">{t('Rempli automatiquement avec le compte connecté au client Steam de ce PC.')}</span>
        )}
      </label>

      {!account.encryptionAvailable && (
        <p className="form__error">{IS_LINUX
            ? t('Aucun trousseau de clés (GNOME Keyring ou KWallet) n’est disponible : la clé ne peut pas être enregistrée.')
            : t('Le chiffrement de Windows n’est pas disponible : la clé ne peut pas être enregistrée.')}</p>
      )}
      {error && <p className="form__error">{error}</p>}

      <div className="modal__actions">
        {account.configured && (
          <button type="button" className="button button--ghost" onClick={() => setEditing(false)}>
            {t('Annuler')}
          </button>
        )}
        <button type="submit" className="button button--primary" disabled={saving || !account.encryptionAvailable}>
          {saving && <span className="spinner" />}
          {saving ? t('Vérification…') : t('Connecter')}
        </button>
      </div>
    </form>
  )
}

function EpicPanel({ account, onChanged }: { account: EpicAccount; onChanged: (a: EpicAccount) => void }): React.JSX.Element {
  const [busy, setBusy] = useState<'window' | 'code' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState(false)
  const [code, setCode] = useState('')

  const loginWithWindow = async (): Promise<void> => {
    setBusy('window')
    setError(null)
    const result = await window.api.loginEpic()
    setBusy(null)
    if (result.ok) onChanged(result.account)
    else if (!('cancelled' in result)) setError(result.error)
  }

  const loginWithCode = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setBusy('code')
    setError(null)
    const result = await window.api.loginEpicWithCode(code)
    setBusy(null)
    if (result.ok) {
      setCode('')
      onChanged(result.account)
    } else if (!('cancelled' in result)) {
      setError(result.error)
    }
  }

  if (account.configured) {
    const name = account.displayName ?? t('Compte Epic Games')
    return (
      <div className="account">
        <div className="account__identity">
          <div className="account__avatar account__avatar--initial" aria-hidden>
            {name.trim().charAt(0).toUpperCase() || 'E'}
          </div>
          <div>
            <p className="account__name">{name}</p>
            <p className="account__id">{t('Compte Epic {id}', { id: account.accountId ?? '' })}</p>
          </div>
          <span className="account__status">{t('Connecté')}</span>
        </div>
        <p className="modal__text">
          {IS_LINUX
            ? t('L’application lit tes jeux possédés, ton temps de jeu et tes amis Epic. La session est chiffrée par le trousseau de ton bureau sur ce PC ; ton mot de passe n’a jamais transité par l’application.')
            : t('L’application lit tes jeux possédés, ton temps de jeu et tes amis Epic. La session est chiffrée par Windows sur ce PC ; ton mot de passe n’a jamais transité par l’application.')}
        </p>
        <p className="modal__text modal__text--note">
          {t('Pour voir l’activité de tes amis, l’application se connecte au service de discussion d’Epic : tant qu’elle est ouverte, tu apparais en ligne pour eux, comme avec le launcher Epic.')}
        </p>
        <div className="modal__actions">
          <button type="button" className="button button--ghost button--danger" onClick={async () => onChanged(await window.api.removeEpicAccount())}>
            {t('Déconnecter')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="form">
      <p className="modal__text">
        {t('Connecte ton compte Epic Games pour voir aussi les jeux que tu n’as pas installés, ton temps de jeu et tes amis. Tu te connectes sur la page officielle d’Epic : l’application ne voit ni ton mot de passe ni ton code de sécurité.')}
      </p>
      <p className="modal__text modal__text--note">
        {t('Epic n’ouvre pas officiellement ces données aux autres applications : la connexion passe par les mêmes accès que les launchers Legendary et Heroic, et peut cesser de fonctionner si Epic les modifie.')}
      </p>

      {!account.encryptionAvailable && (
        <p className="form__error">{IS_LINUX
            ? t('Aucun trousseau de clés (GNOME Keyring ou KWallet) n’est disponible : la connexion ne peut pas être enregistrée.')
            : t('Le chiffrement de Windows n’est pas disponible : la connexion ne peut pas être enregistrée.')}</p>
      )}
      {error && <p className="form__error">{error}</p>}

      <div className="modal__actions">
        <button
          type="button"
          className="button button--primary"
          onClick={loginWithWindow}
          disabled={busy !== null || !account.encryptionAvailable}
        >
          {busy === 'window' && <span className="spinner" />}
          {busy === 'window' ? t('Connexion en cours…') : t('Se connecter à Epic Games')}
        </button>
      </div>

      {!manual ? (
        <button type="button" className="link link--subtle" onClick={() => setManual(true)}>
          {t('La fenêtre de connexion ne fonctionne pas ?')}
        </button>
      ) : (
        <form className="manual" onSubmit={loginWithCode}>
          <p className="modal__text">
            1.{' '}
            <button type="button" className="link" onClick={() => window.api.openExternalPage('epic-login')}>
              {t('Ouvre la page de connexion d’Epic')}
            </button>{' '}
            {t('dans ton navigateur et connecte-toi.')}
            <br />
            {t('2. La page affiche alors un texte qui contient')} <code>authorizationCode</code>
            {t(' : copie ce code (ou tout le texte) ici.')}
          </p>
          <div className="field__row">
            <input
              className="field__input field__input--mono"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t('Code à 32 caractères')}
              autoComplete="off"
              spellCheck={false}
              required
            />
            <button type="submit" className="button" disabled={busy !== null || !account.encryptionAvailable}>
              {busy === 'code' && <span className="spinner" />}
              {t('Valider')}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

function GeneralPanel(props: {
  prefs: Preferences
  onChange: (changes: Partial<Preferences>) => void
  robot: RobotProgress | null
  robotWorn: AccessoryId[]
  update: ReturnType<typeof useUpdate>
  onOpenUpdate: () => void
}): React.JSX.Element {
  const { prefs, onChange, robot, robotWorn, update, onOpenUpdate } = props
  const [info, setInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    void window.api.getAppInfo().then(setInfo)
  }, [])

  return (
    <div className="form">
      <Choice<LanguageChoice>
        label={t('Langue')}
        hint={
          IS_LINUX
            ? t('La langue de l’interface, des notifications et des menus. « Comme le système » suit la langue de ton ordinateur.')
            : t('La langue de l’interface, des notifications et des menus. « Comme Windows » suit la langue de ton ordinateur.')
        }
        value={prefs.language}
        options={[
          { value: 'auto', label: IS_LINUX ? t('Comme le système') : t('Comme Windows') },
          { value: 'fr', label: 'Français' },
          { value: 'en', label: 'English' }
        ]}
        onChange={(language) => onChange({ language })}
      />
      <Toggle
        label={t('Garder l’application ouverte à la fermeture')}
        hint={
          IS_LINUX
            ? t('Fermer la fenêtre la range dans la zone de notification. L’application continue d’y suivre tes parties et tes amis.')
            : t('Fermer la fenêtre la range dans la zone de notification, à côté de l’horloge. C’est ainsi que l’application mesure le temps passé sur les jeux Battle.net et Ubisoft Connect, qui ne le donnent pas.')
        }
        checked={prefs.closeToTray}
        onChange={(closeToTray) => onChange({ closeToTray })}
      />
      <Toggle
        label={IS_LINUX ? t('Démarrer avec la session') : t('Démarrer avec Windows')}
        hint={
          info && !info.packaged
            ? t('Disponible dans la version installée de l’application.')
            : prefs.closeToTray
              ? t('L’application s’ouvre discrètement dans la zone de notification à l’ouverture de ta session.')
              : t('La bibliothèque s’ouvre à l’ouverture de ta session.')
        }
        checked={prefs.startWithWindows}
        disabled={!info?.packaged}
        onChange={(startWithWindows) => onChange({ startWithWindows })}
      />
      <Toggle
        label={info?.quickLauncher.state === 'ok' ? t('Lanceur rapide ({shortcut})', { shortcut: info.quickLauncher.shortcut }) : t('Lanceur rapide')}
        hint={
          prefs.quickLauncher && info?.quickLauncher.state === 'taken'
            ? t('Les raccourcis Ctrl+Alt+Espace, Ctrl+Maj+Espace, Alt+Maj+Espace et Ctrl+Alt+J sont tous déjà pris par d’autres applications : le lanceur ne peut pas s’ouvrir.')
            : t('Depuis n’importe où, {shortcut} ouvre une recherche : tape le début du nom, puis Entrée pour lancer le jeu.', {
                shortcut: info?.quickLauncher.state === 'ok' ? info.quickLauncher.shortcut : t('un raccourci clavier')
              })
        }
        checked={prefs.quickLauncher}
        onChange={(quickLauncher) => {
          onChange({ quickLauncher })
          // L'état du raccourci (libre ou pris) est relu une fois l'option appliquée.
          window.setTimeout(() => void window.api.getAppInfo().then(setInfo), 300)
        }}
      />
      <Toggle
        label={t('Bandes-annonces sur l’accueil')}
        hint={t('Après 5 secondes sans bouger la souris, l’affiche du jeu laisse place à sa bande-annonce, sans le son. Elle s’efface dès que tu bouges. Jamais pendant une partie, ni quand la fenêtre est cachée.')}
        checked={prefs.heroTrailers}
        onChange={(heroTrailers) => onChange({ heroTrailers })}
      />
      <Toggle
        label={t('Précédemment dans…')}
        hint={t('Quand tu relances un jeu délaissé depuis deux semaines, un rappel le temps qu’il démarre : ta dernière partie, les succès de ce jour-là, ta dernière capture et ta note.')}
        checked={prefs.previously}
        onChange={(previously) => onChange({ previously })}
      />
      <Toggle
        label={t('Prévenir quand un jeu est prêt')}
        hint={t('Une notification quand Steam a fini d’installer ou de mettre à jour un jeu, même Relais fermé dans la zone de notification. Un clic lance le jeu.')}
        checked={prefs.downloadAlerts}
        onChange={(downloadAlerts) => onChange({ downloadAlerts })}
      />
      <Toggle
        label={t('Prévenir des jeux offerts par Epic')}
        hint={
          IS_LINUX
            ? t('Une notification quand Epic Games offre un nouveau jeu (en général le jeudi à 17 h). La liste vient de la boutique publique d’Epic, sans ton compte.')
            : t('Une notification Windows quand Epic Games offre un nouveau jeu (en général le jeudi à 17 h). La liste vient de la boutique publique d’Epic, sans ton compte.')
        }
        checked={prefs.notifyEpicFree}
        onChange={(notifyEpicFree) => onChange({ notifyEpicFree })}
      />
      <Toggle
        label={t('Soldes de ma liste de souhaits Steam')}
        hint={t('Une notification quand un jeu de ta liste de souhaits Steam passe en solde, une fois par réduction. Vérifié toutes les 6 heures ; la liste doit être publique sur ton profil Steam.')}
        checked={prefs.wishlistAlerts}
        onChange={(wishlistAlerts) => onChange({ wishlistAlerts })}
      />
      <Toggle
        label={t('Bilan de la semaine')}
        hint={t('Le dimanche soir, une notification résume ton temps de jeu de la semaine et tes jeux les plus joués.')}
        checked={prefs.weeklyRecap}
        onChange={(weeklyRecap) => onChange({ weeklyRecap })}
      />
      <Toggle
        label={t('Effet verre')}
        hint={t('Barres, panneaux et boutons en verre translucide, posés sur l’image du jeu mis en avant, comme sur les appareils Apple. Désactivé, Relais reprend son habillage sombre et opaque, plus léger pour une petite carte graphique.')}
        checked={prefs.glass}
        onChange={(glass) => onChange({ glass })}
      />
      <Toggle
        label={t('Le robot Relais')}
        hint={t('Il cligne des yeux sur l’accueil, s’endort quand tu t’absentes et s’anime quand un jeu se lance.')}
        checked={prefs.mascot}
        onChange={(mascot) => onChange({ mascot })}
      />
      <Wardrobe worn={robotWorn} progress={robot} onChange={(robotWear) => onChange({ robotWear })} />
      <Choice<TvAuto>
        label={t('Mode télé')}
        hint={
          prefs.tvAuto === 'manette'
            ? t('Relais passe en mode télé dès qu’une manette s’allume (il suffit d’appuyer sur un bouton), et s’il en trouve une à son ouverture. F11 l’ouvre et le referme à tout moment.')
            : prefs.tvAuto === 'demarrage'
              ? t('Relais s’ouvre directement en mode télé. F11 ou Échap le referment.')
              : t('F11 ouvre le mode télé : plein écran, jeux en grand, tout se pilote à la manette.')
        }
        value={prefs.tvAuto}
        options={[
          { value: 'jamais', label: t('Avec F11') },
          { value: 'demarrage', label: t('À l’ouverture') },
          { value: 'manette', label: t('Avec une manette') }
        ]}
        onChange={(tvAuto) => onChange({ tvAuto })}
      />
      <Toggle
        label={t('Sons du mode télé')}
        hint={t('De petits sons quand la sélection bouge, s’ouvre ou se ferme, pour sentir la manette répondre.')}
        checked={prefs.tvSounds}
        onChange={(tvSounds) => onChange({ tvSounds })}
      />
      <Choice<string>
        label={t('Écran de veille du mode télé')}
        hint={
          prefs.tvSaver > 0
            ? t('Sans bouton touché pendant ce temps (et sans jeu en cours), le mode télé laisse place à tes jeux et le robot s’endort. Rien ne reste fixe à l’écran, ce qui ménage les télés OLED.')
            : t('Le mode télé reste affiché tel quel.')
        }
        value={String(prefs.tvSaver)}
        options={TV_SAVER_CHOICES.map((m) => ({ value: String(m), label: m === 0 ? t('Jamais') : `${m} min` }))}
        onChange={(v) => onChange({ tvSaver: Number(v) })}
      />
      {prefs.tvSaver > 0 && (
        <Choice<TvSaverMode>
          label={t('Pendant la veille')}
          hint={
            prefs.tvSaverMode === 'videos'
              ? t('Les bandes-annonces de tes favoris et de ta liste de souhaits Steam (la liste demande ta clé Steam), dans le désordre. Sans bande-annonce à passer, les images reprennent.')
              : t('Les grandes images de tes jeux installés, en fondu lent.')
          }
          value={prefs.tvSaverMode}
          options={[
            { value: 'images', label: t('Images de tes jeux') },
            { value: 'videos', label: t('Bandes-annonces') }
          ]}
          onChange={(tvSaverMode) => onChange({ tvSaverMode })}
        />
      )}
      {prefs.tvSaver > 0 && prefs.tvSaverMode === 'videos' && (
        <Toggle
          label={t('Son des bandes-annonces')}
          hint={t('Le son monte doucement à chaque vidéo, à un volume modéré. Coupé, elles passent en silence.')}
          checked={prefs.tvSaverSound}
          onChange={(tvSaverSound) => onChange({ tvSaverSound })}
        />
      )}
      <Choice<string>
        label={t('Rappel de pause')}
        hint={
          prefs.breakReminder > 0
            ? IS_LINUX
              ? t('Une notification après ce temps de jeu d’affilée, puis à nouveau à chaque palier.')
              : t('Une notification après ce temps de jeu d’affilée, puis à nouveau à chaque palier. Si Windows est en « Ne pas déranger » pendant les jeux, elle t’attend dans le centre de notifications.')
            : t('Aucun rappel pendant les longues parties.')
        }
        value={String(prefs.breakReminder)}
        options={BREAK_REMINDER_CHOICES.map((m) => ({
          value: String(m),
          label: m === 0 ? t('Jamais') : m % 60 ? t('{h} h {m}', { h: Math.floor(m / 60), m: m % 60 }) : t('{h} h', { h: m / 60 })
        }))}
        onChange={(v) => onChange({ breakReminder: Number(v) })}
      />
      <Choice<FriendAlerts>
        label={t('Quand un ami lance un jeu')}
        hint={
          prefs.friendAlerts === 'followed'
            ? t('Choisis qui suivre avec la cloche à côté de chaque ami, dans le panneau Amis.')
            : IS_LINUX
              ? t('Une notification quand un ami Steam ou Epic commence une partie (vérifié chaque minute).')
              : t('Une notification Windows quand un ami Steam ou Epic commence une partie (vérifié chaque minute).')
        }
        value={prefs.friendAlerts}
        options={[
          { value: 'all', label: t('Tous mes amis') },
          { value: 'followed', label: t('Ceux que je suis') },
          { value: 'off', label: t('Jamais') }
        ]}
        onChange={(friendAlerts) => onChange({ friendAlerts })}
      />
      <Backups />
      <LogSetting />
      <UpdateSetting
        version={info?.version ?? null}
        status={update.status}
        checking={update.checking}
        onCheck={() => void update.check()}
        onOpen={onOpenUpdate}
      />
      {/* Sous Linux, c'est Lutris qui mesure le temps de jeu Battle.net et Ubisoft Connect. */}
      {!IS_LINUX && (
        <p className="modal__text modal__text--note">
          {info?.playtimeSince
            ? t('Temps de jeu Battle.net et Ubisoft Connect mesuré depuis le {date}.', {
                date: new Date(info.playtimeSince).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })
              })
            : t('Le temps de jeu Battle.net et Ubisoft Connect sera mesuré dès que tu lanceras un de leurs jeux.')}
        </p>
      )}
    </div>
  )
}

const longDate = (at: number): string =>
  new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(at)

/** Sauvegardes quotidiennes des réglages et de l'historique, avec restauration en un clic. */
function Backups(): React.JSX.Element {
  const [list, setList] = useState<BackupEntry[] | null>(null)
  const [chosen, setChosen] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void window.api.listBackups().then((l) => {
      setList(l)
      setChosen(l[0]?.id ?? '')
    })
  }, [])
  const label = (b: BackupEntry): string => (b.beforeRestore ? t('Avant restauration, {date}', { date: longDate(b.at) }) : longDate(b.at))
  const restore = async (): Promise<void> => {
    setBusy(true)
    // L'application redémarre aussitôt la sauvegarde remise en place.
    if (!(await window.api.restoreBackup(chosen))) setBusy(false)
  }
  return (
    <div className="toggle toggle--choice backups">
      <span className="toggle__text">
        <span className="toggle__label">{t('Sauvegardes')}</span>
        <span className="toggle__hint">
          {t('Chaque jour, favoris, collections, suivi, notes, historique et réglages sont copiés (les 14 derniers jours sont gardés). Jamais tes comptes : ils restent chiffrés et propres à ce PC.')}
        </span>
      </span>
      {list === null ? null : list.length === 0 ? (
        <span className="backups__none">{t('Première sauvegarde dans quelques minutes.')}</span>
      ) : confirming ? (
        <div className="backups__row">
          <span className="backups__ask">{t('Remettre la sauvegarde et redémarrer ?')}</span>
          <button type="button" className="button button--ghost" onClick={() => setConfirming(false)} disabled={busy}>
            {t('Annuler')}
          </button>
          <button type="button" className="button button--primary" onClick={() => void restore()} disabled={busy}>
            {busy && <span className="spinner" />}
            {t('Restaurer')}
          </button>
        </div>
      ) : (
        <div className="backups__row">
          <select className="sort__select backups__select" value={chosen} onChange={(e) => setChosen(e.target.value)} aria-label={t('Sauvegarde à restaurer')}>
            {list.map((b) => (
              <option key={b.id} value={b.id}>
                {label(b)}
              </option>
            ))}
          </select>
          <button type="button" className="button" onClick={() => setConfirming(true)} disabled={!chosen}>
            {t('Restaurer…')}
          </button>
        </div>
      )}
    </div>
  )
}

/** Journal des erreurs : combien cette semaine, la dernière, et de quoi l'ouvrir pour la lire ou l'envoyer. */
function LogSetting(): React.JSX.Element {
  const [info, setInfo] = useState<LogInfo | null>(null)
  useEffect(() => {
    void window.api.getLogInfo().then(setInfo)
  }, [])
  const last = info && info.errorsThisWeek > 0 ? info.last : null
  return (
    <div className="toggle toggle--choice">
      <span className="toggle__text">
        <span className="toggle__label">{t('Journal des erreurs')}</span>
        <span className="toggle__hint">
          {t('Ce qui a échoué (un jeu qui ne se lance pas, une plateforme illisible, un plantage) est noté dans un fichier texte, sans tes clés ni tes codes. Utile pour comprendre un problème après coup.')}
        </span>
      </span>
      <div className="log-setting">
        {info && (
          <span className="log-setting__state">
            {last
              ? tn(info.errorsThisWeek, '{n} erreur ces 7 derniers jours. La dernière, {date} :', '{n} erreurs ces 7 derniers jours. La dernière, {date} :', {
                  date: firstOfMonth(longDate(last.at))
                })
              : t('Aucune erreur ces 7 derniers jours.')}
            {last && <span className="log-setting__last">{last.message}</span>}
          </span>
        )}
        <button type="button" className="button" onClick={() => void window.api.openLog()}>
          {t('Ouvrir le journal')}
        </button>
      </div>
    </div>
  )
}

function Choice<T extends string>(props: {
  label: string
  hint: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}): React.JSX.Element {
  const { label, hint, value, options, onChange } = props
  return (
    <div className="toggle toggle--choice">
      <span className="toggle__text">
        <span className="toggle__label">{label}</span>
        <span className="toggle__hint">{hint}</span>
      </span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            className={`segmented__option${value === o.value ? ' segmented__option--active' : ''}`}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Garde-robe du robot : un aperçu, et les accessoires gagnés (les autres disent comment les gagner). */
function Wardrobe({ worn, progress, onChange }: { worn: AccessoryId[]; progress: RobotProgress | null; onChange: (worn: AccessoryId[]) => void }): React.JSX.Element {
  return (
    <div className="wardrobe">
      <span className="wardrobe__robot" aria-hidden>
        <img src={robotUrl} alt="" draggable={false} />
        <RobotWearLayer wear={worn} className="robot-wear" />
      </span>
      <div className="wardrobe__text">
        <span className="toggle__label">{t('Garde-robe du robot')}</span>
        <span className="toggle__hint">{t('Des accessoires gagnés en jouant. Il les porte sur l’accueil et dans le mode télé.')}</span>
        <div className="wardrobe__items">
          {ACCESSORIES.map((a) => {
            const state = progress ? accessoryState(a.id, progress) : { unlocked: false, remaining: null }
            return (
              <button
                key={a.id}
                type="button"
                className={`chip${worn.includes(a.id) ? ' chip--active' : ''}`}
                disabled={!state.unlocked}
                aria-pressed={worn.includes(a.id)}
                title={
                  state.unlocked
                    ? worn.includes(a.id)
                      ? t('L’enlever')
                      : t('Le lui mettre')
                    : t('À gagner : {goal}{remaining}', {
                        goal: a.goal.charAt(0).toLowerCase() + a.goal.slice(1),
                        remaining: state.remaining ? ` (${state.remaining})` : ''
                      })
                }
                onClick={() => onChange(toggleWear(worn, a.id))}
              >
                {!state.unlocked && (
                  <svg className="wardrobe__lock" viewBox="0 0 12 12" width="11" height="11" aria-hidden>
                    <rect x="2" y="5.2" width="8" height="5.8" rx="1.3" fill="currentColor" />
                    <path d="M3.9 5.2V3.9a2.1 2.1 0 0 1 4.2 0v1.3" fill="none" stroke="currentColor" strokeWidth="1.3" />
                  </svg>
                )}
                {a.label}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function Toggle(props: {
  label: string
  hint: string
  checked: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}): React.JSX.Element {
  const { label, hint, checked, disabled, onChange } = props
  return (
    <label className={`toggle${disabled ? ' toggle--disabled' : ''}`}>
      <span className="toggle__text">
        <span className="toggle__label">{label}</span>
        <span className="toggle__hint">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        className="toggle__input"
        checked={checked && !disabled}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="toggle__switch" aria-hidden />
    </label>
  )
}