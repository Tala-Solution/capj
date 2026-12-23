"""Génère les modèles Excel gratuits de web/public/modeles.
À relancer seulement pour les modifier : python3 scripts/modeles-excel.py (dépendance : openpyxl).
Puis les enregistrer une fois avec LibreOffice, pour que les dates calculées s'affichent aussi en mode protégé et en aperçu :
soffice --headless --convert-to xlsx --outdir /tmp/modeles web/public/modeles/*.xlsx, et recopier le résultat."""
from datetime import date, timedelta
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

DOSSIER = Path(__file__).parent.parent / 'web' / 'public' / 'modeles'
NUIT, VIOLET, CLAIR = '0A2540', '5B3FE0', 'F2EFFF'
trait = Side(style='thin', color='D5DBE5')
CADRE = Border(top=trait, bottom=trait, left=trait, right=trait)
SAISIE = PatternFill('solid', fgColor=CLAIR)
POLICE = 'Calibri'


def titre(ws, texte, aide):
    ws['A1'] = texte
    ws['A1'].font = Font(name=POLICE, size=18, bold=True, color=NUIT)
    ws['A2'] = aide
    ws['A2'].font = Font(name=POLICE, size=11, color='425466')
    ws.sheet_view.showGridLines = False


def entetes(ws, ligne, noms):
    for i, nom in enumerate(noms, 1):
        c = ws.cell(ligne, i, nom)
        c.font = Font(name=POLICE, bold=True, color='FFFFFF')
        c.fill = PatternFill('solid', fgColor=NUIT)
        c.alignment = Alignment(vertical='center', wrap_text=True)
        c.border = CADRE
    ws.row_dimensions[ligne].height = 34


def pied(ws, ligne):
    c = ws.cell(ligne, 1, 'Modèle gratuit proposé par CapJ')
    c.hyperlink = 'https://capj.fr/'
    c.font = Font(name=POLICE, size=10, color=VIOLET, underline='single')


def imprimer(ws, ligne_titre=None):
    ws.page_setup.orientation = 'landscape'
    ws.page_setup.paperSize = 9
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    if ligne_titre:
        ws.print_title_rows = f'{ligne_titre}:{ligne_titre}'


def feries(a):
    x, b, c = a % 19, a // 100, a % 100
    d, e = divmod(b, 4)
    g = (b - (b + 8) // 25 + 1) // 3
    h = (19 * x + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    m = (32 + 2 * e + 2 * i - h - k) % 7
    n = (x + 11 * h + 22 * m) // 451
    mois, jour = divmod(h + m - 7 * n + 114, 31)
    paques = date(a, mois, jour + 1)
    return sorted([(date(a, 1, 1), "Jour de l'an"), (paques + timedelta(1), 'Lundi de Pâques'), (date(a, 5, 1), 'Fête du Travail'),
                   (date(a, 5, 8), 'Victoire de 1945'), (paques + timedelta(39), 'Ascension'), (paques + timedelta(50), 'Lundi de Pentecôte'),
                   (date(a, 7, 14), 'Fête nationale'), (date(a, 8, 15), 'Assomption'), (date(a, 11, 1), 'Toussaint'),
                   (date(a, 11, 11), 'Armistice de 1918'), (date(a, 12, 25), 'Noël')])


def retroplanning():
    wb = Workbook()
    ws = wb.active
    ws.title = 'Rétroplanning'
    titre(ws, 'Rétroplanning', 'Remplissez les cases violettes : les dates se calculent en jours ouvrés, en remontant depuis la livraison.')
    ws['A4'], ws['B4'] = 'Date de livraison', date(2027, 3, 15)
    ws['A5'], ws['B5'] = 'Commencer au plus tard le', '=C8'
    for r in (4, 5):
        ws.cell(r, 1).font = Font(name=POLICE, bold=True)
        ws.cell(r, 2).number_format = 'dd/mm/yyyy'
        ws.cell(r, 2).font = Font(name=POLICE, bold=True)
        ws.cell(r, 2).alignment = Alignment(horizontal='left')
        ws.cell(r, 2).border = CADRE
    ws['B4'].fill = SAISIE
    entetes(ws, 7, ['Étape', 'Durée (jours ouvrés)', 'Début au plus tard', 'Fin au plus tard', 'Responsable', 'Fait ?'])
    etapes = [('Cadrage et arborescence', 3), ('Maquettes', 8), ('Rédaction des textes', 7), ('Développement', 15),
              ('Tests et corrections', 5), ('Marge', 4), ('Mise en ligne', 1), (None, None), (None, None), (None, None)]
    premier, dernier = 8, 8 + len(etapes) - 1
    f = "'Jours fériés'!$A$4:$A$60"
    for r, (nom, duree) in enumerate(etapes, premier):
        ws.cell(r, 1, nom)
        ws.cell(r, 2, duree)
        # Étape vide (durée absente) : elle reprend la date de la suivante, sans rien afficher (format de nombre ci-dessous).
        suivante = f'IF(B{r + 1}="",D{r + 1},WORKDAY(C{r + 1},-1,{f}))' if r < dernier else f'WORKDAY($B$4+1,-1,{f})'
        ws.cell(r, 4, f'={suivante}')
        ws.cell(r, 3, f'=IF(B{r}="",D{r},IF(B{r}<=1,D{r},WORKDAY(D{r},-(B{r}-1),{f})))')
        for col in range(1, 7):
            c = ws.cell(r, col)
            c.border = CADRE
            c.font = Font(name=POLICE)
            if col in (3, 4):
                c.number_format = '[$-40C]ddd dd/mm/yyyy'  # jours en français sur tout ordinateur
                c.alignment = Alignment(horizontal='left')
            else:
                c.fill = SAISIE
            if col == 2:
                c.alignment = Alignment(horizontal='center')
    from openpyxl.formatting.rule import FormulaRule
    ws.conditional_formatting.add(f'C{premier}:D{dernier}', FormulaRule(formula=[f'$B{premier}=""'], font=Font(color='FFFFFF')))
    ws.conditional_formatting.add(f'A{premier}:F{dernier}', FormulaRule(formula=[f'$F{premier}="Oui"'], font=Font(color='697386', strike=True)))
    d = DataValidation(type='whole', operator='between', formula1='1', formula2='500', allow_blank=True, showErrorMessage=True,
                       errorTitle='Durée', error='Indiquez un nombre entier de jours ouvrés, 1 au minimum.')
    d.add(f'B{premier}:B{dernier}')
    o = DataValidation(type='list', formula1='"Oui,Non"', allow_blank=True)
    o.add(f'F{premier}:F{dernier}')
    ws.add_data_validation(d)
    ws.add_data_validation(o)
    ws.cell(dernier + 1, 1, 'Total').font = Font(name=POLICE, bold=True)
    t = ws.cell(dernier + 1, 2, f'=SUM(B{premier}:B{dernier})')
    t.font, t.alignment = Font(name=POLICE, bold=True), Alignment(horizontal='center')
    pied(ws, dernier + 3)
    for col, w in zip('ABCDEF', (32, 14, 20, 20, 20, 10)):
        ws.column_dimensions[col].width = w
    ws.freeze_panes = 'A8'
    imprimer(ws)

    jf = wb.create_sheet('Jours fériés')
    titre(jf, 'Jours fériés et fermetures', 'Ajoutez vos fermetures à la suite, une date par ligne (jusqu\'à la ligne 60).')
    entetes(jf, 3, ['Date', 'Nom'])
    r = 4
    for a in (2026, 2027, 2028):
        for j, nom in feries(a):
            jf.cell(r, 1, j).number_format = 'dd/mm/yyyy'
            jf.cell(r, 1).alignment = Alignment(horizontal='left')
            jf.cell(r, 2, nom)
            r += 1
    for x in range(4, 61):
        for col in (1, 2):
            jf.cell(x, col).border = CADRE
            jf.cell(x, col).font = Font(name=POLICE)
            if x >= r:
                jf.cell(x, col).fill = SAISIE
                if col == 1:
                    jf.cell(x, 1).number_format = 'dd/mm/yyyy'
    jf.column_dimensions['A'].width, jf.column_dimensions['B'].width = 16, 32
    jf.freeze_panes = 'A4'
    imprimer(jf, 3)
    wb.save(DOSSIER / 'retroplanning.xlsx')


def journal():
    wb = Workbook()
    ws = wb.active
    ws.title = 'Décisions'
    titre(ws, 'Journal des décisions', 'Une ligne par décision, écrite le jour même. Effacez les trois exemples pour commencer.')
    entetes(ws, 4, ['Date', 'Décision', 'Raison', 'Décideur', 'Conséquence', 'Statut'])
    exemples = [
        (date(2027, 1, 12), 'Le blog attendra la deuxième version', 'Aucun article prêt avant mars', 'Camille', '6 tickets passent en réserve', 'En vigueur'),
        (date(2027, 1, 19), 'Paiement par carte seulement', 'Le virement concerne moins de 5 % des commandes', 'Malik', 'Développement réduit de 3 jours', 'En vigueur'),
        (date(2027, 2, 2), 'Mise en ligne un lundi', 'Toute l\'équipe est présente le lendemain', 'Camille', 'Date fixée au 15 mars', 'En vigueur'),
    ]
    for r in range(5, 105):
        for col in range(1, 7):
            c = ws.cell(r, col, exemples[r - 5][col - 1] if r - 5 < len(exemples) else None)
            c.border = CADRE
            c.font = Font(name=POLICE)
            c.alignment = Alignment(vertical='top', wrap_text=True, horizontal='left')
            if col == 1:
                c.number_format = 'dd/mm/yyyy'
    s = DataValidation(type='list', formula1='"En vigueur,Remplacée,À revoir"', allow_blank=True)
    s.add('F5:F104')
    ws.add_data_validation(s)
    ws.auto_filter.ref = 'A4:F104'
    pied(ws, 106)
    for col, w in zip('ABCDEF', (13, 38, 42, 16, 34, 15)):
        ws.column_dimensions[col].width = w
    ws.freeze_panes = 'A5'
    ws.print_area = 'A1:F30'
    imprimer(ws, 4)
    wb.save(DOSSIER / 'journal-des-decisions.xlsx')


if __name__ == '__main__':
    DOSSIER.mkdir(parents=True, exist_ok=True)
    retroplanning()
    journal()
