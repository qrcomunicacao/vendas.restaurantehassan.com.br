<?php
function brnum(string $s,int $scale): int {
 $s=trim(str_replace(['R$',"\xc2\xa0"],'',$s));
 if (!preg_match('/^(-?)(\d+|\d{1,3}(?:\.\d{3})+)(?:,(\d{1,'.$scale.'}))?$/D',$s,$m)) throw new RuntimeException('Número inválido: '.$s);
 $n=(int)str_replace('.','',$m[2]) * (10**$scale) + (int)str_pad($m[3]??'', $scale,'0');
 return $m[1]==='-' ? -$n : $n;
}
function datebr(string $s): string {
 $d=DateTimeImmutable::createFromFormat('!d/m/Y',$s);
 if (!$d || $d->format('d/m/Y')!==$s) throw new RuntimeException('Data inválida: '.$s);
 return $d->format('Y-m-d');
}
function parseReport(string $path): array {
 $raw=file_get_contents($path); if ($raw===false || strlen($raw)>15*1024*1024) throw new RuntimeException('Arquivo indisponível ou acima de 15 MB.');
 $hash=hash('sha256',$raw); $raw=preg_replace('/^\xEF\xBB\xBF/','',$raw);
 if (!preg_match('//u',$raw)) $raw=iconv('Windows-1252','UTF-8',$raw);
 if ($raw===false) throw new RuntimeException('Codificação inválida.');
 $f=fopen('php://temp','w+'); fwrite($f,$raw); rewind($f); unset($raw);
 $header=false; $period=null; $rows=[]; $tot=array_fill(0,7,0); $footer=null; $line=0; $company='';
 try {while (($r=fgetcsv($f,0,';','"',''))!==false) {
  $line++; $r=array_map(fn($v)=>trim((string)$v),$r); $joined=implode(' ',$r);
  if (!$header) {
   if (preg_match('/Empresa:\s*([^;]+?)(?=\s{2,}|$)/u',$joined,$m)) $company=trim($m[1]);
   if (preg_match('/Período\s+(\d{2}\/\d{2}\/\d{4})\s+à\s+(\d{2}\/\d{2}\/\d{4})/u',$joined,$m)) $period=[datebr($m[1]),datebr($m[2])];
   if (($r[0]??'')==='Código') { $expected=['Código','Descrição','','Cfop','Valor Unitário','Qtd','Und','Vendedor','Data','SubTotal','Desconto','Acréscimo','Total','Serviço','Nº Pessoas','','T.com Serviço','Mesa / Cartao','','%']; if ($r!==$expected) throw new RuntimeException('Colunas diferentes do CSV homologado. Exporte a Listagem de Venda Avulso com os mesmos campos.'); $header=true; }
   continue;
  }
  if (trim($joined)==='' || str_starts_with($r[0]??'','Guardião Web Versão:')) continue;
  if (count($r)!==20) throw new RuntimeException('Número de colunas inválido na linha '.$line);
  if ($r[0]==='' && $r[5]!=='') { if ($footer!==null) throw new RuntimeException('Mais de um total de fechamento.'); $footer=array_map(fn($i)=>brnum($r[$i],$i===5?3:2),[5,9,10,11,12,13,16]); continue; }
  if ($footer!==null || !ctype_digit($r[0]) || $r[1]==='') throw new RuntimeException('Linha inesperada: '.$line);
  $date=datebr($r[8]); if (!$period || $date<$period[0] || $date>$period[1]) throw new RuntimeException('Data fora do período na linha '.$line);
  $v=array_map(fn($i)=>brnum($r[$i],$i===5?3:2),[5,9,10,11,12,13,16]);
  if ($v[1]-$v[2]+$v[3]!==$v[4] || $v[4]+$v[5]!==$v[6]) throw new RuntimeException('Inconsistência financeira na linha '.$line);
  foreach ($v as $i=>$n) $tot[$i]+=$n;
  $rows[]=[$date,$r[0],$r[1],$r[3],$r[6],$r[7],$r[17],$v[0],brnum($r[4],2),$v[1],$v[2],$v[3],$v[4],$v[5],$v[6],(ctype_digit($r[14]) ? (int)$r[14] : throw new RuntimeException('Número de pessoas inválido na linha '.$line))];
 }} finally {fclose($f);}
 if (!$header || !$period || $period[0]>$period[1] || !$rows || $footer===null || $tot!==$footer) throw new RuntimeException('Relatório incompleto ou totais divergentes. Nenhum dado foi alterado.');
 return ['period'=>$period,'rows'=>$rows,'totals'=>$tot,'hash'=>$hash,'company'=>$company];
}
