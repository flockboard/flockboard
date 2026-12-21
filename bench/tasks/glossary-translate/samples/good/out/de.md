# Harborline 4.0: Tidepool ist da

Heute veröffentlichen wir Harborline 4.0, das größte Update, seit wir vor zwei Jahren den kostenlosen Tarif eingeführt haben. Die wichtigste Neuerung ist Tidepool, eine neue Art, jeden Lauf in Ihrem Arbeitsbereich an einem Ort zu sehen.

## Warum wir Tidepool gebaut haben

Teams haben uns immer wieder dieselbe Geschichte erzählt. Ein Deployment schlägt um 2 Uhr nachts fehl, die Person in Rufbereitschaft öffnet fünf Tabs, und niemand kann sagen, welcher Lauf was geändert hat. Die Logs liegen in einem Tool, das Dashboard in einem anderen und die Rollback-Schaltfläche ganz woanders. Tidepool führt alles zusammen.

## Was ist neu

- **Eine Zeitleiste pro Arbeitsbereich.** Jeder Lauf, vom schnellen Test bis zum vollständigen Produktions-Deployment, erscheint auf einer einzigen Zeitleiste. Klicken Sie auf einen Lauf, um seine Eingaben, seine Logs und die Personen zu sehen, die ihn freigegeben haben.
- **Rollback mit einem Klick.** Wenn ein Lauf schiefgeht, können Sie direkt aus der Zeitleiste einen Rollback starten. Harborline hält die letzten zehn erfolgreichen Läufe bereit, daher dauert ein Rollback meist weniger als eine Minute.
- **Ein ruhigeres Dashboard.** Das neue Dashboard zeigt nur, was Aufmerksamkeit braucht: fehlgeschlagene Läufe, ausstehende Freigaben und Warnungen für alle, die diese Woche Bereitschaft haben. Alles andere ist einen Klick entfernt.
- **Schnellere Synchronisierung im Terminal.** `hbl sync` lädt jetzt nur noch geänderte Dateien hoch, sodass die Synchronisierung eines großen Arbeitsbereichs Sekunden statt Minuten dauert.

## Für Teams in Bereitschaft

Bei der Entwicklung von Tidepool haben wir mit Bereitschaftsteams aus vierzig Unternehmen zusammengearbeitet. Ihr wichtigster Wunsch war einfach: Zeig mir während eines Vorfalls den letzten guten Lauf und lass mich dorthin zurückkehren. Genau das leistet der Rollback-Ablauf. Warnungen im Dashboard verlinken jetzt direkt auf den Lauf, der sie ausgelöst hat.

## Preise

Tidepool ist in jedem Tarif enthalten, auch im kostenlosen Tarif. Arbeitsbereiche im kostenlosen Tarif behalten den Verlauf der Läufe dreißig Tage lang, kostenpflichtige Tarife ein ganzes Jahr. Teams im kostenlosen Tarif werden künftig zusätzlichen Verlauf kaufen können, ohne ein Upgrade durchzuführen.

## Wie es weitergeht

Diese Version ist ein erster Schritt. Wir werden die Tidepool-Zeitleiste künftig über eine öffentliche API für Tools von Drittanbietern öffnen, und wir planen, denselben Rollback mit einem Klick auch für Datenbankmigrationen anzubieten. Wenn Sie `hbl sync` in Ihrer CI nutzen, aktualisieren Sie die CLI vor Montag auf Version 4.0.

## Jetzt ausprobieren

Harborline 4.0 wird ab sofort ausgerollt. Öffnen Sie Ihren Arbeitsbereich, wählen Sie Tidepool in der Seitenleiste und wählen Sie einen beliebigen Lauf, um zu beginnen. Fragen? Unser Support-Team und das Community-Forum helfen Ihnen gern.
