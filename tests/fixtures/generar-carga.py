# Genera los archivos de prueba de la carga desde Excel (datos ficticios). Uso:
#   python3 tests/fixtures/generar-carga.py
# Necesita openpyxl; si hay LibreOffice (soffice), también guarda una copia pasada por LibreOffice.
import datetime as dt
import os
import shutil
import subprocess
import tempfile

import openpyxl

AQUI = os.path.dirname(os.path.abspath(__file__))
D = dt.date


def hoja(wb, nombre, filas, formatos=None):
    ws = wb.create_sheet(nombre)
    for f in filas:
        ws.append(f)
    for ref, fmt in (formatos or {}).items():
        ws[ref].number_format = fmt
    return ws


def completa():
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    hoja(wb, 'Marcas', [['Nombre'], ['Alba'], ['Costa']])
    hoja(wb, 'Hoteles', [
        ['Código', 'Nombre', 'Marca', 'Foco', 'Latitud', 'Longitud'],
        [101, 'Hotel Alfa', 'Alba', 'Sí', 41.3874, 2.1686],
        [202, 'Hotel Beta', 'costa', 'No', None, None],
        [303, 'Hotel Gamma', None, None, None, None],
        ['A12', 'Hotel Malo', None, None, None, None],
        [404, 'Hotel Doble', None, None, None, None],
        [404, 'Hotel Doble bis', None, None, None, None],
    ])
    hoja(wb, 'Catálogo', [
        ['Código', 'Indicador', 'Unidad', 'Visible', 'Acumulado', 'Mejor si', 'Objetivo', 'Definición'],
        ['absentismo', None, None, 'Sí', 'Media', 'Baja', 0.045, None],
        ['vacantes', None, None, 'No', None, None, 5, None],
        ['horas_formacion', 'Horas de formación', 'n', 'Sí', 'Se suman', 'Sube', 10, 'Horas de formación del mes.'],
        ['desviacion', None, None, None, 'Media', None, None, None],
        ['inventado', None, None, 'Sí', None, None, None, None],
    ], {'G2': '0.0%'})
    hoja(wb, 'Personas', [
        ['ID app', 'Nombre', 'Código hotel', 'Hotel', 'Puesto', 'Departamento', 'Desde', 'Contacto', 'Fecha de salida'],
        [None, 'Laura Ejemplo', 101, 'Hotel Alfa', 'Directora de hotel', 'Dirección', D(2025, 1, 1), 'laura@ejemplo.com', None],
        [None, 'Marc Ejemplo', 202, None, 'Jefe de Recepción', 'Recepción', D(2024, 6, 1), None, None],
        [None, 'Núria Ejemplo', 101, None, 'Jefa de RR. HH.', 'RR. HH.', None, None, D(2026, 10, 31)],
        [None, 'Pau Ejemplo', 999, None, 'Jefe de Cocina', None, None, None, None],
        [None, 'Sin Puesto', 303, None, None, None, None, None, None],
    ], {'G2': 'dd/mm/yyyy', 'G3': 'dd/mm/yyyy', 'I4': 'dd/mm/yyyy'})
    hoja(wb, 'Interacciones', [
        ['Ref', 'Fecha', 'Hora', 'Código hotel', 'Tipo', 'Asunto', 'Personas', 'Lo importante', 'Registrado por'],
        [1, D(2026, 11, 20), dt.time(10, 30), 101, 'Visita', 'Ronda de otoño', 'Laura Ejemplo; marc ejemplo', 'Todo en orden.', None],
        [2, '05/12/2026', None, 202, 'one-to-one', None, 'Marc Ejemplo', None, 'Otra Persona'],
        [3, D(2026, 12, 1), None, 101, 'Comida', None, None, None, None],
        [4, D(2026, 12, 2), None, 101, 'Llamada', None, 'Persona Desconocida', None, None],
    ], {'B2': 'dd/mm/yyyy', 'C2': 'hh:mm', 'B4': 'dd/mm/yyyy', 'B5': 'dd/mm/yyyy'})
    hoja(wb, 'Tareas', [
        ['Ref interacción', 'Descripción', 'Responsable', 'Fecha prevista', 'Estado', 'Fecha fin'],
        [1, 'Mandar el plan de turnos', 'Laura Ejemplo', D(2026, 12, 15), None, None],
        [1, 'Revisar vacantes', 'Alguien de fuera', None, 'Completada', D(2026, 11, 30)],
        [4, 'Llamar otra vez', None, None, None, None],
        [9, 'Sin interacción', None, None, None, None],
    ], {'D2': 'dd/mm/yyyy', 'F3': 'dd/mm/yyyy'})
    hoja(wb, 'Indicadores', [
        ['Código hotel', 'Hotel', 'Mes', 'Estado', 'Fecha de corte', 'Rot. voluntaria (%)', 'Absentismo (%)', 'Vacantes (n)',
         'Coste social (€)', 'Presupuesto (€)', 'Horas de formación (n)', 'Desv. coste social (%)'],
        [101, 'Hotel Alfa', '2026-10', 'Cierre', None, 1.2, 0.05, 3, 100000, 95000, 12, 5.3],
        [101, 'Hotel Alfa', D(2026, 11, 1), 'Provisional', D(2026, 11, 15), 0.8, 4.0, 4, 50000, 95000, 6, None],
        [202, 'Hotel Beta', '2026-11', 'Cierre', None, '1,6', '4,4 %', 7, '412.300', '400.000', None, None],
        ['BCN', 'Total Barcelona', 'nov 2026', 'Cierre', None, 1.4, 4.8, 20, None, None, None, None],
        [303, 'Hotel Gamma', '2026-11', None, None, 150, None, 'x', None, None, None, None],
        [303, 'Hotel Gamma', '2026-10', 'Cierre', None, 1.0, None, None, None, None, None, None],
        [303, 'Hotel Gamma', '10/2026', 'Cierre', None, 1.1, None, None, None, None, None, None],
        [999, 'Hotel Fantasma', '2026-11', 'Cierre', None, 1.0, None, None, None, None, None, None],
        [101, 'Hotel Alfa', '2030-01', None, None, 1.0, None, None, None, None, None, None],
    ], {'G2': '0.0%', 'C3': 'mmm-yy', 'E3': 'dd/mm/yyyy'})
    hoja(wb, 'Instrucciones', [['Esta hoja no se carga.']])
    return wb


def cambios():
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    hoja(wb, 'Personas', [
        ['Nombre', 'Código hotel', 'Puesto', 'Desde', 'Fecha de salida'],
        ['Marc Ejemplo', 101, 'Jefe de Recepción', D(2026, 12, 1), None],
        ['Laura Ejemplo', None, None, None, D(2026, 12, 10)],
    ], {'D2': 'dd/mm/yyyy', 'E3': 'dd/mm/yyyy'})
    return wb


def main():
    a = os.path.join(AQUI, 'carga-completa.xlsx')
    completa().save(a)
    cambios().save(os.path.join(AQUI, 'carga-cambios.xlsx'))
    csv = ('Código hotel;Hotel;Mes;Estado;Fecha de corte;Rot. voluntaria (%);Vacantes (n)\r\n'
           '101;Hotel Alfa;2026-11;Cierre;;0,9;5\r\n'
           '202;Hotel Beta;2026-11;Provisional;20/11/2026;1,7;\r\n'
           '101;Hotel Alfa;10/2026;Cierre;;1,3;3\r\n')
    with open(os.path.join(AQUI, 'carga-indicadores.csv'), 'wb') as f:
        f.write(csv.encode('cp1252'))  # como el CSV que guarda Excel en Windows
    if shutil.which('soffice'):
        with tempfile.TemporaryDirectory() as t:
            subprocess.run(['soffice', '--headless', '--convert-to', 'xlsx', '--outdir', t, a], check=True, capture_output=True)
            shutil.copy(os.path.join(t, 'carga-completa.xlsx'), os.path.join(AQUI, 'carga-completa-libreoffice.xlsx'))
    print('Hecho')


main()
