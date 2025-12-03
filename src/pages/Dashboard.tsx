import { useEffect, useState } from 'react';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import type { Kategorien, Ausgaben, Budgets } from '@/types/app';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, LineChart, Line, Legend } from 'recharts';
import { TrendingUp, TrendingDown, Wallet, Target, AlertCircle, PlusCircle, Calendar, Euro } from 'lucide-react';
import { format, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import { de } from 'date-fns/locale';
import { APP_IDS } from '@/types/app';

const COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#f97316', '#a855f7', '#ec4899', '#6b7280'];

interface NewExpense {
  betrag: string;
  kategorie: string;
  beschreibung: string;
  datum: string;
  zahlungsort: string;
  zahlungsmethode: string;
  notizen: string;
}

export default function Dashboard() {
  const [kategorien, setKategorien] = useState<Kategorien[]>([]);
  const [ausgaben, setAusgaben] = useState<Ausgaben[]>([]);
  const [budgets, setBudgets] = useState<Budgets[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [newExpense, setNewExpense] = useState<NewExpense>({
    betrag: '',
    kategorie: '',
    beschreibung: '',
    datum: format(new Date(), 'yyyy-MM-dd'),
    zahlungsort: '',
    zahlungsmethode: 'bargeld',
    notizen: ''
  });

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setLoading(true);
      setError(null);
      const [kat, ausg, bud] = await Promise.all([
        LivingAppsService.getKategorien(),
        LivingAppsService.getAusgaben(),
        LivingAppsService.getBudgets()
      ]);
      setKategorien(kat);
      setAusgaben(ausg);
      setBudgets(bud);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler beim Laden der Daten');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitExpense(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);

    try {
      await LivingAppsService.createAusgabenEntry({
        betrag: parseFloat(newExpense.betrag),
        kategorie: createRecordUrl(APP_IDS.KATEGORIEN, newExpense.kategorie),
        beschreibung: newExpense.beschreibung,
        datum: newExpense.datum + 'T12:00', // date/datetimeminute format
        zahlungsort: newExpense.zahlungsort,
        zahlungsmethode: newExpense.zahlungsmethode as any,
        notizen: newExpense.notizen
      });

      setDialogOpen(false);
      setNewExpense({
        betrag: '',
        kategorie: '',
        beschreibung: '',
        datum: format(new Date(), 'yyyy-MM-dd'),
        zahlungsort: '',
        zahlungsmethode: 'bargeld',
        notizen: ''
      });

      await loadData();
    } catch (err) {
      alert('Fehler beim Speichern: ' + (err instanceof Error ? err.message : 'Unbekannter Fehler'));
    } finally {
      setSubmitting(false);
    }
  }

  // --- BERECHNUNGEN ---

  // Aktueller Monat
  const now = new Date();
  const monthStart = startOfMonth(now);
  const monthEnd = endOfMonth(now);

  const currentMonthExpenses = ausgaben.filter(a => {
    if (!a.fields.datum) return false;
    const date = new Date(a.fields.datum);
    return date >= monthStart && date <= monthEnd;
  });

  const totalCurrentMonth = currentMonthExpenses.reduce((sum, a) => sum + (a.fields.betrag || 0), 0);

  // Letzter Monat zum Vergleich
  const lastMonthStart = startOfMonth(subMonths(now, 1));
  const lastMonthEnd = endOfMonth(subMonths(now, 1));
  const lastMonthExpenses = ausgaben.filter(a => {
    if (!a.fields.datum) return false;
    const date = new Date(a.fields.datum);
    return date >= lastMonthStart && date <= lastMonthEnd;
  });
  const totalLastMonth = lastMonthExpenses.reduce((sum, a) => sum + (a.fields.betrag || 0), 0);

  const monthlyChange = totalLastMonth > 0
    ? ((totalCurrentMonth - totalLastMonth) / totalLastMonth) * 100
    : 0;

  // Budgets für aktuellen Monat
  const activeMonthlyBudgets = budgets.filter(b => {
    if (b.fields.zeitraum_typ !== 'monatlich') return false;
    if (!b.fields.gueltig_ab) return true; // Kein Startdatum = immer aktiv
    const start = new Date(b.fields.gueltig_ab);
    const end = b.fields.gueltig_bis ? new Date(b.fields.gueltig_bis) : null;
    return start <= now && (!end || end >= now);
  });

  const totalMonthlyBudget = activeMonthlyBudgets.reduce((sum, b) => sum + (b.fields.budgetbetrag || 0), 0);
  const budgetUsagePercent = totalMonthlyBudget > 0 ? (totalCurrentMonth / totalMonthlyBudget) * 100 : 0;

  // Ausgaben nach Kategorien
  const expensesByCategory = currentMonthExpenses.reduce((acc, ausgabe) => {
    const kategorieId = extractRecordId(ausgabe.fields.kategorie);
    if (!kategorieId) return acc;

    const kategorie = kategorien.find(k => k.record_id === kategorieId);
    const name = kategorie?.fields.kategoriename || 'Unbekannt';

    if (!acc[name]) {
      acc[name] = 0;
    }
    acc[name] += ausgabe.fields.betrag || 0;
    return acc;
  }, {} as Record<string, number>);

  const categoryChartData = Object.entries(expensesByCategory).map(([name, value]) => ({
    name,
    value: Math.round(value * 100) / 100
  }));

  // Budget-Übersicht pro Kategorie
  const budgetOverview = activeMonthlyBudgets.map(budget => {
    const kategorieId = extractRecordId(budget.fields.kategorie);
    const kategorie = kategorien.find(k => k.record_id === kategorieId);
    const name = kategorie?.fields.kategoriename || 'Unbekannt';

    const spent = currentMonthExpenses
      .filter(a => extractRecordId(a.fields.kategorie) === kategorieId)
      .reduce((sum, a) => sum + (a.fields.betrag || 0), 0);

    const budgetAmount = budget.fields.budgetbetrag || 0;
    const usagePercent = budgetAmount > 0 ? (spent / budgetAmount) * 100 : 0;

    return {
      name,
      spent: Math.round(spent * 100) / 100,
      budget: Math.round(budgetAmount * 100) / 100,
      remaining: Math.round((budgetAmount - spent) * 100) / 100,
      usagePercent: Math.round(usagePercent * 10) / 10,
      status: usagePercent >= 100 ? 'over' : usagePercent >= 80 ? 'warning' : 'ok'
    };
  }).sort((a, b) => b.usagePercent - a.usagePercent);

  // Letzte 6 Monate Trend
  const last6MonthsTrend = Array.from({ length: 6 }, (_, i) => {
    const monthDate = subMonths(now, 5 - i);
    const start = startOfMonth(monthDate);
    const end = endOfMonth(monthDate);

    const monthExpenses = ausgaben.filter(a => {
      if (!a.fields.datum) return false;
      const date = new Date(a.fields.datum);
      return date >= start && date <= end;
    });

    const total = monthExpenses.reduce((sum, a) => sum + (a.fields.betrag || 0), 0);

    return {
      month: format(monthDate, 'MMM yyyy', { locale: de }),
      ausgaben: Math.round(total * 100) / 100
    };
  });

  // Zahlungsmethoden Verteilung
  const paymentMethodsData = currentMonthExpenses.reduce((acc, a) => {
    const method = a.fields.zahlungsmethode || 'sonstige';
    if (!acc[method]) {
      acc[method] = 0;
    }
    acc[method] += a.fields.betrag || 0;
    return acc;
  }, {} as Record<string, number>);

  const paymentChartData = Object.entries(paymentMethodsData).map(([name, value]) => ({
    name: name.charAt(0).toUpperCase() + name.slice(1),
    value: Math.round(value * 100) / 100
  }));

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Lade Dashboard...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-red-600 flex items-center gap-2">
              <AlertCircle className="h-5 w-5" />
              Fehler
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-gray-700 mb-4">{error}</p>
            <Button onClick={loadData}>Erneut versuchen</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Finanzmanager</h1>
            <p className="text-gray-600 mt-1">
              Übersicht für {format(now, 'MMMM yyyy', { locale: de })}
            </p>
          </div>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button size="lg" className="gap-2">
                <PlusCircle className="h-5 w-5" />
                Neue Ausgabe
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Neue Ausgabe erfassen</DialogTitle>
                <DialogDescription>
                  Erfassen Sie hier eine neue Ausgabe für Ihre Finanzübersicht.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleSubmitExpense} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="betrag">Betrag (EUR) *</Label>
                    <Input
                      id="betrag"
                      type="number"
                      step="0.01"
                      required
                      value={newExpense.betrag}
                      onChange={(e) => setNewExpense({ ...newExpense, betrag: e.target.value })}
                      placeholder="0.00"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="kategorie">Kategorie *</Label>
                    <Select
                      required
                      value={newExpense.kategorie}
                      onValueChange={(value) => setNewExpense({ ...newExpense, kategorie: value })}
                    >
                      <SelectTrigger id="kategorie">
                        <SelectValue placeholder="Wählen Sie eine Kategorie" />
                      </SelectTrigger>
                      <SelectContent>
                        {kategorien.map((kat) => (
                          <SelectItem key={kat.record_id} value={kat.record_id}>
                            {kat.fields.kategoriename || 'Unbenannt'}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="beschreibung">Wofür? *</Label>
                  <Input
                    id="beschreibung"
                    required
                    value={newExpense.beschreibung}
                    onChange={(e) => setNewExpense({ ...newExpense, beschreibung: e.target.value })}
                    placeholder="z.B. Einkauf im Supermarkt"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="datum">Datum *</Label>
                    <Input
                      id="datum"
                      type="date"
                      required
                      value={newExpense.datum}
                      onChange={(e) => setNewExpense({ ...newExpense, datum: e.target.value })}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="zahlungsmethode">Zahlungsmethode</Label>
                    <Select
                      value={newExpense.zahlungsmethode}
                      onValueChange={(value) => setNewExpense({ ...newExpense, zahlungsmethode: value })}
                    >
                      <SelectTrigger id="zahlungsmethode">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="bargeld">Bargeld</SelectItem>
                        <SelectItem value="kreditkarte">Kreditkarte</SelectItem>
                        <SelectItem value="debitkarte">Debitkarte</SelectItem>
                        <SelectItem value="paypal">PayPal</SelectItem>
                        <SelectItem value="ueberweisung">Überweisung</SelectItem>
                        <SelectItem value="sonstige">Sonstige</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="zahlungsort">Zahlungsort</Label>
                  <Input
                    id="zahlungsort"
                    value={newExpense.zahlungsort}
                    onChange={(e) => setNewExpense({ ...newExpense, zahlungsort: e.target.value })}
                    placeholder="z.B. REWE, Amazon"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="notizen">Notizen</Label>
                  <Textarea
                    id="notizen"
                    value={newExpense.notizen}
                    onChange={(e) => setNewExpense({ ...newExpense, notizen: e.target.value })}
                    placeholder="Zusätzliche Informationen..."
                    rows={3}
                  />
                </div>

                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={submitting}>
                    Abbrechen
                  </Button>
                  <Button type="submit" disabled={submitting}>
                    {submitting ? 'Speichere...' : 'Speichern'}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">
                Ausgaben diesen Monat
              </CardTitle>
              <Wallet className="h-5 w-5 text-gray-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{totalCurrentMonth.toFixed(2)} €</div>
              <div className="flex items-center gap-1 text-sm mt-2">
                {monthlyChange >= 0 ? (
                  <>
                    <TrendingUp className="h-4 w-4 text-red-500" />
                    <span className="text-red-500">+{monthlyChange.toFixed(1)}%</span>
                  </>
                ) : (
                  <>
                    <TrendingDown className="h-4 w-4 text-green-500" />
                    <span className="text-green-500">{monthlyChange.toFixed(1)}%</span>
                  </>
                )}
                <span className="text-gray-500 ml-1">vs. letzter Monat</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">
                Monatliches Budget
              </CardTitle>
              <Target className="h-5 w-5 text-gray-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{totalMonthlyBudget.toFixed(2)} €</div>
              <div className="flex items-center gap-2 text-sm mt-2">
                <div className="flex-1 bg-gray-200 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full ${
                      budgetUsagePercent >= 100
                        ? 'bg-red-500'
                        : budgetUsagePercent >= 80
                        ? 'bg-yellow-500'
                        : 'bg-green-500'
                    }`}
                    style={{ width: `${Math.min(budgetUsagePercent, 100)}%` }}
                  />
                </div>
                <span className="text-gray-700 font-medium">{budgetUsagePercent.toFixed(0)}%</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">
                Anzahl Transaktionen
              </CardTitle>
              <Calendar className="h-5 w-5 text-gray-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{currentMonthExpenses.length}</div>
              <p className="text-sm text-gray-500 mt-2">
                Durchschnitt: {currentMonthExpenses.length > 0 ? (totalCurrentMonth / currentMonthExpenses.length).toFixed(2) : '0.00'} € pro Transaktion
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">
                Verfügbares Budget
              </CardTitle>
              <Euro className="h-5 w-5 text-gray-400" />
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-bold ${totalMonthlyBudget - totalCurrentMonth < 0 ? 'text-red-600' : 'text-green-600'}`}>
                {(totalMonthlyBudget - totalCurrentMonth).toFixed(2)} €
              </div>
              <p className="text-sm text-gray-500 mt-2">
                {totalMonthlyBudget - totalCurrentMonth < 0 ? 'Budget überschritten' : 'Noch verfügbar'}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Budget Warnungen */}
        {budgetOverview.some(b => b.status !== 'ok') && (
          <Card className="border-yellow-200 bg-yellow-50">
            <CardHeader>
              <CardTitle className="text-yellow-800 flex items-center gap-2">
                <AlertCircle className="h-5 w-5" />
                Budget-Warnungen
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {budgetOverview
                .filter(b => b.status !== 'ok')
                .map((budget, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3 bg-white rounded-lg">
                    <div>
                      <span className="font-medium">{budget.name}</span>
                      <span className="text-sm text-gray-600 ml-2">
                        {budget.spent.toFixed(2)} € von {budget.budget.toFixed(2)} €
                      </span>
                    </div>
                    <Badge variant={budget.status === 'over' ? 'destructive' : 'secondary'}>
                      {budget.usagePercent.toFixed(0)}%
                    </Badge>
                  </div>
                ))}
            </CardContent>
          </Card>
        )}

        {/* Charts Row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Ausgaben nach Kategorien */}
          <Card>
            <CardHeader>
              <CardTitle>Ausgaben nach Kategorien</CardTitle>
              <CardDescription>Verteilung im {format(now, 'MMMM yyyy', { locale: de })}</CardDescription>
            </CardHeader>
            <CardContent>
              {categoryChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={categoryChartData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      outerRadius={80}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      {categoryChartData.map((_entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: number) => `${value.toFixed(2)} €`} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[300px] flex items-center justify-center text-gray-500">
                  Keine Ausgaben im aktuellen Monat
                </div>
              )}
            </CardContent>
          </Card>

          {/* Budget-Übersicht */}
          <Card>
            <CardHeader>
              <CardTitle>Budget-Übersicht</CardTitle>
              <CardDescription>Ausgaben vs. Budget pro Kategorie</CardDescription>
            </CardHeader>
            <CardContent>
              {budgetOverview.length > 0 ? (
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={budgetOverview}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip formatter={(value: number) => `${value.toFixed(2)} €`} />
                    <Legend />
                    <Bar dataKey="spent" fill="#ef4444" name="Ausgegeben" />
                    <Bar dataKey="budget" fill="#10b981" name="Budget" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[300px] flex items-center justify-center text-gray-500">
                  Keine aktiven Budgets vorhanden
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Charts Row 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 6-Monats-Trend */}
          <Card>
            <CardHeader>
              <CardTitle>Ausgaben-Trend</CardTitle>
              <CardDescription>Letzte 6 Monate</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={last6MonthsTrend}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip formatter={(value: number) => `${value.toFixed(2)} €`} />
                  <Line type="monotone" dataKey="ausgaben" stroke="#3b82f6" strokeWidth={2} name="Ausgaben" />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Zahlungsmethoden */}
          <Card>
            <CardHeader>
              <CardTitle>Zahlungsmethoden</CardTitle>
              <CardDescription>Verteilung im {format(now, 'MMMM yyyy', { locale: de })}</CardDescription>
            </CardHeader>
            <CardContent>
              {paymentChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={paymentChartData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      outerRadius={80}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      {paymentChartData.map((_entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: number) => `${value.toFixed(2)} €`} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[300px] flex items-center justify-center text-gray-500">
                  Keine Zahlungsmethoden-Daten verfügbar
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Letzte Transaktionen */}
        <Card>
          <CardHeader>
            <CardTitle>Letzte Transaktionen</CardTitle>
            <CardDescription>Die 10 neuesten Ausgaben</CardDescription>
          </CardHeader>
          <CardContent>
            {currentMonthExpenses.length > 0 ? (
              <div className="space-y-3">
                {currentMonthExpenses
                  .sort((a, b) => new Date(b.fields.datum || '').getTime() - new Date(a.fields.datum || '').getTime())
                  .slice(0, 10)
                  .map((ausgabe) => {
                    const kategorieId = extractRecordId(ausgabe.fields.kategorie);
                    const kategorie = kategorien.find(k => k.record_id === kategorieId);

                    return (
                      <div key={ausgabe.record_id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{ausgabe.fields.beschreibung}</span>
                            {kategorie && (
                              <Badge variant="outline">{kategorie.fields.kategoriename}</Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-4 text-sm text-gray-500 mt-1">
                            {ausgabe.fields.datum && (
                              <span>{format(new Date(ausgabe.fields.datum), 'dd.MM.yyyy', { locale: de })}</span>
                            )}
                            {ausgabe.fields.zahlungsort && (
                              <span>{ausgabe.fields.zahlungsort}</span>
                            )}
                            {ausgabe.fields.zahlungsmethode && (
                              <span className="capitalize">{ausgabe.fields.zahlungsmethode}</span>
                            )}
                          </div>
                        </div>
                        <div className="text-lg font-bold text-red-600">
                          {(ausgabe.fields.betrag || 0).toFixed(2)} €
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                <Wallet className="h-12 w-12 mx-auto mb-3 text-gray-400" />
                <p>Noch keine Ausgaben im aktuellen Monat</p>
                <Button onClick={() => setDialogOpen(true)} className="mt-4" variant="outline">
                  Erste Ausgabe erfassen
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
