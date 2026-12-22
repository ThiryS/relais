; Dossier d'installation proposé : E:\Programmes, pour ne rien installer sur C:.
; L'installeur relit l'emplacement précédent dans le registre : on ne l'écrit que s'il est vide,
; pour qu'une mise à jour respecte un dossier choisi à la main. Sans lecteur E:, rien ne change.
!macro preInit
  SetRegView 64
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  StrCmp $0 "" 0 dossierDejaChoisi
  IfFileExists "E:\*.*" 0 dossierDejaChoisi
    WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "E:\Programmes\Centralisation des jeux"
  dossierDejaChoisi:
  SetRegView 32
!macroend

; Depuis la 0.8.0, l'application s'appelle « Relais » : on retire les raccourcis de l'ancien nom.
!macro customInstall
  Delete "$DESKTOP\Centralisation des jeux.lnk"
  Delete "$SMPROGRAMS\Centralisation des jeux.lnk"
!macroend
