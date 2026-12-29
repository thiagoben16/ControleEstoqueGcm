/*const livros = [
  { titulo: "1984", autor: "George Orwell", ano: 1949 },
  { titulo: "Dom Casmurro", autor: "Machado de Assis", ano: 1899 },
  { titulo: "O Hobbit", autor: "J.R.R. Tolkien", ano: 1937 }
];

//.map => transforma a lista de Objetos em uma lista só de Strings(titulos)
const titulos = livros.map(livro => livro.titulo)

//.filter => com < 1950 tras uma lista de objetos com ano inferior a 1950
const livrosAntigos = livros.filter(livro => livro.ano <= 1949)

//.find => retorna apenas o primeiro objeto encontra do nao um array
const livroMachado = livros.find(livro => livro.autor === "Machado de Assis")
console.log({titulos, livroMachado, livrosAntigos})*/

/*
ARRAY - É UMA COLEÇÃO DE DADDOS COM ESSE RECURSO PODEMOS COLOCAR MAS DE UM VALOR EM APENAS UMA VARIAVEL
*/
/*

let estados = ["Rio de Janeiro", "São Paulo", "Bahia"]
console.log(estados[0]) //em um array cada variavel está um uma posição especifica representada por um indice numérico


/*
    Alterando uma variável 
*/

//let estado = "parana"
//estados[0] = estado
// 
//
////deforma mais direta
//estados[1] = "Mato Grosso"
//
//console.log(estados)
//
//var titulo = "Programador";
//var quantidadeDeVagas = 5;
//var vagaAtiva = true;
//
//let vaga = [titulo, quantidadeDeVagas, vagaAtiva]
//
//console.log(vaga)
//
//
////contagem de elementos em um array
//var linguagens = ["JavaScript", "PHP", "JAVA", "C#"];
//
//console.log(linguagens.length);
//// Vai imprimir 4
//
///** Tipos de Dados
// * Undefind e null podem ser utlizados para representar ausencia de valor.
// * Undefind é É tanto o nome de um tipo quanto o nome do único valor que esse tipo pode receber.
// * uma variavem é undefined quando nao há um valor atribuído a ela.
// * NULL - quando ainda nao sabemos ou não decidimos o tipo do valor da variável podemos declarar~
// * como null para que possamos decidir isso mais adiante.
// * 
// */
//
//****/


//var numero_1 = 2;
//var numero_2 = 3;
//var numero_3 = 1;
//
//if(numero_1 > numero_2 && numero_1 < numero_3){
//        console.log(true)
//}
//
//else{
//     console.log(false)
//}

/*
Objeto Literal - é uma estrutura de lingaguagem javascript que serve para ajudaR a agrupar dados
*/

//var produto ={
//    id:9, 
//    nome:"Cafeteira Elétrica", 
//    preco:99.00
//}

//id, nome e preco - sao dados do produto
//Objeto literal reúne diverso dados relacionados a um produto
// a propriedade de um objeto literal é composta por uma par Chave:valor - preco:99.00

//console.log(produto.id, produto.nome, produto.preco)

//Objeto Literal é usado quando precisamos agrupar dados de um mesmo dominio
//quando criamos objetos para cada contexto temos uma melhor organização dos dados



//Acessando Propriedades de Objeto Literal

//Propriedade é a relação de chave/valor que armazena um dado de um objeto
//EX:. nome:"Thiago"
// a chave (nome) funciona como um identificador da propriedade, com ela podemos acesar o valor de um objeto
// o valor ("thiago") é o conteúdo de uma propriedade.

//


// colecção de Objetos

var colecao_disciplinas =[
    {id:1, nome:"Português", carga_horaria : 240},
    {id:2, nome:"História", carga_horaria : 240},
    {id:3, nome:"Geografia", carga_horaria : 240},
    {id:4, nome:"matemática", carga_horaria : 240}
]

//mostando uma discplina
console.log(colecao_disciplinas[2]) // mostra o objeto desejado

//acessando um valor de propriedade através da chave]

console.log(colecao_disciplinas[2].nome)