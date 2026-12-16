<?php
declare(strict_types=1);
ini_set('display_errors','0'); date_default_timezone_set('America/Sao_Paulo');
header('Cache-Control: no-store'); header('X-Content-Type-Options: nosniff'); header('X-Frame-Options: DENY'); header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
$secure=(!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS']!=='off');
session_set_cookie_params(['httponly'=>true,'secure'=>$secure,'samesite'=>'Strict']); session_start();
require __DIR__.'/parser.php';
function h($s): string {return htmlspecialchars((string)$s,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
function money($n): string {return 'R$ '.number_format((float)$n/100,2,',','.');}
function qty($n): string {return number_format((float)$n/1000,3,',','.');}
function go(): never {header('Location: index.php',true,303);exit;}
function csrf(): string {return '<input type="hidden" name="csrf" value="'.h($_SESSION['csrf']).'">';}
function flash(string $s): void {$_SESSION['flash']=$s;}
function dateLabel($d): string {return $d?date('d/m/Y',strtotime($d)):'—';}
$_SESSION['csrf']??=bin2hex(random_bytes(32));
if (!is_file(__DIR__.'/config.php')) {http_response_code(503); exit('Configure config.php conforme o README antes de usar.');}
$c=require __DIR__.'/config.php';
try {$db=new PDO('mysql:host='.$c['host'].';dbname='.$c['database'].';charset=utf8mb4',$c['user'],$c['password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false]);} catch(Throwable $e){http_response_code(503);exit('Conexão indisponível. Confira config.php e o banco no hPanel.');}
function query($sql,$args=[]){global $db;$s=$db->prepare($sql);$s->execute($args);return $s;}
try {$installed=(int)query('SELECT COUNT(*) FROM users')->fetchColumn()>0;} catch(Throwable $e){http_response_code(503);exit('Importe schema.sql no phpMyAdmin antes de acessar.');}
$error=''; $preview=null;
if ($_SERVER['REQUEST_METHOD']==='POST') {
 try {
  if (!hash_equals($_SESSION['csrf'],(string)($_POST['csrf']??''))) throw new RuntimeException('Sessão expirada. Recarregue a página.');
  $action=$_POST['action']??'';
  if ($action==='setup' && !$installed) {
   if (strlen($c['setup_key'])<24 || str_starts_with($c['setup_key'],'TROQUE') || !hash_equals($c['setup_key'],(string)($_POST['key']??''))) throw new RuntimeException('Chave de instalação inválida.');
   $email=trim($_POST['email']??'');$pw=$_POST['password']??'';
   if (!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($pw)<12||strlen($pw)>72) throw new RuntimeException('Informe e-mail válido e senha de 12 a 72 caracteres.');
   $db->beginTransaction();query('SELECT id FROM import_lock WHERE id=1 FOR UPDATE');if ((int)query('SELECT COUNT(*) FROM users')->fetchColumn()) throw new RuntimeException('Instalação já concluída.');
   query('INSERT INTO users(email,password_hash) VALUES (?,?)',[$email,password_hash($pw,PASSWORD_DEFAULT)]);$db->commit();flash('Administrador criado. Entre com sua senha.');go();
  }
  if ($action==='login' && $installed) {
   $u=query('SELECT * FROM users WHERE email=?',[trim($_POST['email']??'')])->fetch(PDO::FETCH_ASSOC);
   if (!$u || !password_verify($_POST['password']??'',$u['password_hash'])) {sleep(1);throw new RuntimeException('E-mail ou senha inválidos.');}
   session_regenerate_id(true);$_SESSION['uid']=$u['id'];$_SESSION['csrf']=bin2hex(random_bytes(32));go();
  }
  if (empty($_SESSION['uid'])) throw new RuntimeException('Entre para continuar.');
  if ($action==='logout') {$_SESSION=[];session_destroy();go();}
  if ($action==='preview') {
   unset($_SESSION['pending']);
   $f=$_FILES['csv']??null;
   if (!$f || $f['error']!==UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name']) || strtolower(pathinfo($f['name'],PATHINFO_EXTENSION))!=='csv') throw new RuntimeException('Envie um CSV válido. Confira também o limite de upload do PHP.');
   $p=parseReport($f['tmp_name']);
   if (strcasecmp($p['company'], $c['report_company'] ?? 'HASSAN COZINHA ARABE')!==0) throw new RuntimeException('Empresa do relatório diferente da empresa configurada.');
   $p['filename']=substr(basename($f['name']),0,200); $p['token']=bin2hex(random_bytes(24));
   $_SESSION['pending']=$p; $preview=$p;
  }
  if ($action==='cancel') {unset($_SESSION['pending']);go();}
  if ($action==='commit') {
   $p=$_SESSION['pending']??null;
   if (!$p || !hash_equals($p['token'],(string)($_POST['token']??'')) || empty($_POST['complete'])) throw new RuntimeException('Confirme que o relatório contém todos os lançamentos do período.');
   $db->beginTransaction();query('SELECT id FROM import_lock WHERE id=1 FOR UPDATE');
   $removed=query('DELETE FROM sales WHERE sale_date BETWEEN ? AND ?',$p['period'])->rowCount();
   query('INSERT INTO imports(filename,period_start,period_end,row_count,net_cents,replaced_count,file_hash,user_id) VALUES (?,?,?,?,?,?,?,?)',[$p['filename'],...$p['period'],count($p['rows']),$p['totals'][4],$removed,$p['hash'],$_SESSION['uid']]);
   $id=$db->lastInsertId();
   $st=$db->prepare('INSERT INTO sales(import_id,sale_date,product_code,product_name,cfop,unit,seller,table_code,quantity_milli,unit_cents,gross_cents,discount_cents,extra_cents,net_cents,service_cents,total_cents,people) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
   foreach($p['rows'] as $r) $st->execute([$id,...$r]);
   $db->commit();unset($_SESSION['pending']);flash('Importação concluída: '.count($p['rows']).' lançamentos. '.$removed.' registros anteriores substituídos.');go();
  }
 } catch(Throwable $e){if($db->inTransaction())$db->rollBack();$error=$e instanceof RuntimeException && !($e instanceof PDOException)?$e->getMessage():'Não foi possível concluir. Nenhum dado da importação foi confirmado.'; if($e instanceof PDOException)error_log($e->getMessage());}
}
$logged=!empty($_SESSION['uid']);$notice=$_SESSION['flash']??'';unset($_SESSION['flash']);
?><!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>QR Food Analytics</title><link rel="stylesheet" href="style.css"></head><body>
<?php if(!$logged): ?><main class="login"><div class="brand">QR <span>FOOD ANALYTICS</span></div><section class="panel"><h1><?= $installed?'Acesse seu painel':'Configuração inicial' ?></h1><p class="muted"><?=h($c['restaurant'])?></p><?php if($error||$notice):?><p class="message"><?=h($error?:$notice)?></p><?php endif;?><form method="post"><?=csrf()?><input type="hidden" name="action" value="<?=$installed?'login':'setup'?>"><?php if(!$installed):?><label>Chave de instalação<input type="password" name="key" required></label><?php endif;?><label>E-mail<input type="email" name="email" required></label><label>Senha<input type="password" name="password" required <?=!$installed?'minlength="12"':''?>></label><button> <?=$installed?'Entrar':'Criar administrador'?> </button></form></section></main>
<?php else:
$bounds=query('SELECT MIN(sale_date) a, MAX(sale_date) b FROM sales')->fetch(PDO::FETCH_ASSOC);$start=$_GET['start']??($bounds['a']??date('Y-01-01'));$end=$_GET['end']??($bounds['b']??date('Y-m-d'));
foreach (['start','end'] as $k) {if(!is_string($$k)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$$k)||!strtotime($$k)) $$k=date('Y-m-d');} if($start>$end)[$start,$end]=[$end,$start];
$seller=is_string($_GET['seller']??null)?$_GET['seller']:'';$search=is_string($_GET['q']??null)?trim($_GET['q']):'';
$where='sale_date BETWEEN ? AND ?';$args=[$start,$end];if($seller!==''){$where.=' AND seller=?';$args[]=$seller;}if($search!==''){$where.=' AND (product_name LIKE ? OR product_code=?)';$args[]='%'.$search.'%';$args[]=$search;}
$metrics=query("SELECT COUNT(*) lines,COUNT(DISTINCT product_code) products,COUNT(DISTINCT sale_date) days,COALESCE(SUM(gross_cents),0) gross,COALESCE(SUM(discount_cents),0) discount,COALESCE(SUM(extra_cents),0) extra,COALESCE(SUM(net_cents),0) net,COALESCE(SUM(service_cents),0) service,COALESCE(SUM(total_cents),0) total FROM sales WHERE $where",$args)->fetch(PDO::FETCH_ASSOC);
$months=query("SELECT DATE_FORMAT(sale_date,'%Y-%m') label,SUM(net_cents) value FROM sales WHERE $where GROUP BY label ORDER BY label",$args)->fetchAll(PDO::FETCH_ASSOC);
$days=query("SELECT sale_date label,SUM(net_cents) value FROM sales WHERE $where GROUP BY sale_date ORDER BY sale_date DESC LIMIT 31",$args)->fetchAll(PDO::FETCH_ASSOC);$days=array_reverse($days);
$week=query("SELECT WEEKDAY(sale_date) label,SUM(net_cents) value FROM sales WHERE $where GROUP BY label ORDER BY label",$args)->fetchAll(PDO::FETCH_ASSOC);foreach($week as &$w)$w['label']=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'][(int)$w['label']];unset($w);
$products=query("SELECT product_code,MAX(product_name) name,unit,SUM(quantity_milli) quantity,SUM(net_cents) net,COUNT(*) lines FROM sales WHERE $where GROUP BY product_code,unit ORDER BY net DESC LIMIT 200",$args)->fetchAll(PDO::FETCH_ASSOC);
$sellers=query("SELECT seller label,SUM(net_cents) value FROM sales WHERE $where GROUP BY seller ORDER BY value DESC LIMIT 30",$args)->fetchAll(PDO::FETCH_ASSOC);
$units=query("SELECT unit,SUM(quantity_milli) quantity FROM sales WHERE $where GROUP BY unit ORDER BY unit",$args)->fetchAll(PDO::FETCH_ASSOC);
$history=query('SELECT * FROM imports ORDER BY id DESC LIMIT 30')->fetchAll(PDO::FETCH_ASSOC);
function bars($data){$max=max(1,...array_map(fn($x)=>abs((float)$x['value']),$data));if(!$data){echo '<p class="muted">Sem dados no período.</p>';return;}foreach($data as $x){?><div class="barrow"><span><?=h($x['label'])?></span><div class="track"><i style="width:<?=abs((float)$x['value'])/$max*100?>%"></i></div><b><?=money($x['value'])?></b></div><?php }}
$preview=$preview??($_SESSION['pending']??null);
?>
<header class="top"><div class="brand">QR <span>FOOD ANALYTICS</span></div><nav><a href="#visao">Visão geral</a><a href="#produtos">Produtos</a><a href="#importar">Importar</a><a href="#historico">Histórico</a><form method="post"><?=csrf()?><input type="hidden" name="action" value="logout"><button class="ghost">Sair</button></form></nav></header>
<main id="visao"><div class="hero"><div><p class="eyebrow">GESTÃO COMERCIAL / GARÇOM WEB</p><h1><?=h($c['restaurant'])?></h1><p class="muted">Base: <?=dateLabel($bounds['a'])?> a <?=dateLabel($bounds['b'])?> · Delivery não consolidado</p></div><a class="button" href="#importar">+ Importar relatório</a></div>
<?php if($error||$notice):?><p class="message <?= $error?'err':'' ?>"><?=h($error?:$notice)?></p><?php endif;?>
<form class="filters panel" method="get"><label>Início<input type="date" name="start" value="<?=h($start)?>"></label><label>Fim<input type="date" name="end" value="<?=h($end)?>"></label><label>Vendedor<select name="seller"><option value="">Todos</option><?php foreach(query('SELECT DISTINCT seller FROM sales ORDER BY seller')->fetchAll(PDO::FETCH_COLUMN) as $v):?><option <?= $seller===$v?'selected':''?> value="<?=h($v)?>"><?=h($v)?></option><?php endforeach;?></select></label><label>Produto<input name="q" value="<?=h($search)?>" placeholder="Nome ou código"></label><button>Filtrar</button><a href="index.php">Limpar</a></form>
<div class="kpis"><?php foreach(['Vendas brutas'=>'gross','Descontos'=>'discount','Acréscimos'=>'extra','Vendas após descontos'=>'net','Taxas de serviço'=>'service','Total com serviço'=>'total'] as $label=>$key):?><section class="panel metric"><p><?=h($label)?></p><strong><?=money($metrics[$key])?></strong></section><?php endforeach;?></div>
<div class="submetrics"><?=number_format((float)$metrics['lines'],0,',','.')?> lançamentos · <?=h($metrics['products'])?> códigos de produtos · <?=h($metrics['days'])?> dias com lançamentos <?php foreach($units as $u):?> · <?=qty($u['quantity'])?> <?=h($u['unit'])?><?php endforeach;?></div>
<div class="charts"><section class="panel"><h2>Vendas por mês</h2><?php bars($months);?></section><section class="panel"><h2>Vendas por dia da semana</h2><?php bars($week);?></section><section class="panel"><h2>Últimos 31 dias com lançamentos</h2><?php bars($days);?></section><section class="panel"><h2>Vendas por vendedor</h2><?php bars($sellers);?></section></div>
<section id="produtos" class="panel"><h2>Ranking de produtos</h2><p class="muted">Até 200 combinações de código e unidade, ordenadas por vendas. Itens de valor zero são preservados.</p><div class="tablewrap"><table><thead><tr><th>Código</th><th>Produto</th><th>Quantidade</th><th>Lançamentos</th><th>Vendas</th></tr></thead><tbody><?php foreach($products as $p):?><tr><td><?=h($p['product_code'])?></td><td><?=h($p['name'])?></td><td><?=qty($p['quantity']).' '.h($p['unit'])?></td><td><?=h($p['lines'])?></td><td><?=money($p['net'])?></td></tr><?php endforeach;?></tbody></table></div></section>
<section id="importar" class="panel"><h2>Importar CSV do Garçom Web</h2><p>Exporte a Listagem de Venda Avulso de um período completo, sem filtros de vendedor, produto ou mesa. O arquivo pode ser mensal ou anual. O sistema substitui somente as datas do período informado no relatório.</p><form method="post" enctype="multipart/form-data"><?=csrf()?><input type="hidden" name="action" value="preview"><label>Arquivo CSV (até 15 MB)<input type="file" name="csv" accept=".csv" required></label><button>Validar arquivo</button></form>
<?php if($preview): $old=query('SELECT COUNT(*) FROM sales WHERE sale_date BETWEEN ? AND ?',$preview['period'])->fetchColumn();?><div class="preview"><h3>Prévia de importação</h3><p><?=h($preview['filename'])?> · <?=h($preview['company'])?></p><p><?=dateLabel($preview['period'][0])?> a <?=dateLabel($preview['period'][1])?> · <?=count($preview['rows'])?> lançamentos · <?=money($preview['totals'][4])?> em vendas · <?=money($preview['totals'][6])?> com serviço.</p><p>Totais do arquivo conciliados. <?=h($old)?> lançamentos existentes neste intervalo serão substituídos.</p><form method="post"><?=csrf()?><input type="hidden" name="action" value="commit"><input type="hidden" name="token" value="<?=h($preview['token'])?>"><label class="check"><input type="checkbox" name="complete" required> Confirmo que o CSV é deste restaurante e contém todos os lançamentos do período, sem filtros parciais.</label><button>Confirmar importação</button></form><form method="post"><?=csrf()?><input type="hidden" name="action" value="cancel"><button class="ghost">Cancelar</button></form></div><?php endif;?></section>
<section id="historico" class="panel"><h2>Histórico de importações</h2><div class="tablewrap"><table><thead><tr><th>Importado em (servidor)</th><th>Arquivo</th><th>Período</th><th>Linhas</th><th>Substituídas</th><th>Vendas</th></tr></thead><tbody><?php foreach($history as $p):?><tr><td><?=h($p['imported_at'])?></td><td><?=h($p['filename'])?></td><td><?=dateLabel($p['period_start'])?> – <?=dateLabel($p['period_end'])?></td><td><?=h($p['row_count'])?></td><td><?=h($p['replaced_count'])?></td><td><?=money($p['net_cents'])?></td></tr><?php endforeach;?></tbody></table></div><p class="muted">Registro de operações, não uma cópia recuperável dos dados substituídos. Faça backups do banco.</p></section>
<footer>QR Comunicação · QR Food Analytics 4.0 · Importação manual · Não calcula pedidos, ticket médio ou clientes sem identificadores confiáveis.</footer></main><?php endif;?></body></html>
